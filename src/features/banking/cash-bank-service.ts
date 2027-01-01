import Decimal from 'decimal.js'

import {
  assertLedgerNameFree,
  createGroupLedger,
  ensureSystemLedger,
  isCashOrBankLedger,
} from '#/features/accounting/chart-of-accounts.ts'
import {
  postLedgerEntry,
  reverseLedgerEntry,
} from '#/features/accounting/posting-engine.ts'
import { nextDocumentNumber } from '#/features/documents/document-sequence-service.ts'
import { isValidUpiId } from '#/features/documents/upi-payment.ts'
import { DomainError } from '#/lib/domain-error.ts'

import type {
  LedgerAccountRepository,
  LedgerAccountSystemKey,
} from '#/features/accounting/chart-of-accounts.ts'
import type {
  LedgerLineInput,
  LedgerPostingRepository,
  VoucherType,
} from '#/features/accounting/posting-engine.ts'
import type { FinancialYearRepository } from '#/features/companies/financial-year-service.ts'
import type { DocumentSequenceRepository } from '#/features/documents/document-sequence-service.ts'

export type BankAccountRecord = {
  id: string
  companyId: string
  ledgerAccountId: string
  name: string
  accountNumber: string
  ifsc: string
  upiId: string
  /** Signed: negative for an overdraft. */
  openingBalance: string
  openingDate: string
  openingLedgerEntryId: string | null
  status: 'active' | 'removed'
  createdAt: Date
  updatedAt: Date
}

export type LoanAccountRecord = {
  id: string
  companyId: string
  ledgerAccountId: string
  name: string
  lender: string
  accountNumber: string
  description: string
  /** Percent a year; information only. */
  interestRate: string
  termMonths: number | null
  openingBalance: string
  openingDate: string
  status: 'active' | 'removed'
  createdAt: Date
  updatedAt: Date
}

export type CashBankEntryKind =
  | 'transfer'
  | 'adjustment'
  | 'loan_opening'
  | 'loan_additional'
  | 'loan_repayment'
  | 'loan_fee'
  | 'other_income'

export type CashBankEntryRecord = {
  id: string
  companyId: string
  entryNumber: string
  kind: CashBankEntryKind
  entryDate: string
  /** The ledger the money left (credited). */
  fromAccountId: string
  /** The ledger the money reached (debited). */
  toAccountId: string
  loanAccountId: string | null
  amount: string
  interestAmount: string
  reason: string
  narration: string
  status: 'posted' | 'cancelled'
  ledgerEntryId: string
  cancelLedgerEntryId: string | null
  createdAt: Date
}

export interface CashBankRepository {
  listBankAccounts: (companyId: string) => Promise<Array<BankAccountRecord>>
  /** Inserts or updates by id. */
  saveBankAccount: (record: BankAccountRecord) => Promise<BankAccountRecord>
  listLoans: (companyId: string) => Promise<Array<LoanAccountRecord>>
  /** Row-locking read, so two repayments cannot both use the same balance. */
  lockLoan: (companyId: string, id: string) => Promise<LoanAccountRecord | null>
  saveLoan: (record: LoanAccountRecord) => Promise<LoanAccountRecord>
  listEntries: (
    companyId: string,
    options?: { loanAccountId?: string },
  ) => Promise<Array<CashBankEntryRecord>>
  /** Row-locking read, so an entry cannot be cancelled twice. */
  lockEntry: (
    companyId: string,
    id: string,
  ) => Promise<CashBankEntryRecord | null>
  saveEntry: (record: CashBankEntryRecord) => Promise<CashBankEntryRecord>
}

export type CashBankDependencies = {
  cashBank: CashBankRepository
  posting: LedgerPostingRepository
  ledgers: LedgerAccountRepository
  sequences: DocumentSequenceRepository
  financialYears: FinancialYearRepository
}

export class CashBankError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'CashBankError'
  }
}

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

const IFSC_PATTERN = /^[A-Z]{4}0[A-Z0-9]{6}$/

export function isValidIfsc(value: string) {
  return IFSC_PATTERN.test(value)
}

export function isValidAccountNumber(value: string) {
  return /^[A-Za-z0-9]{6,20}$/.test(value)
}

function money(value: string, label: string) {
  if (!/^\d+(\.\d{1,2})?$/.test(value.trim())) {
    throw new CashBankError(`${label} must be a valid amount`)
  }
  return new Decimal(value.trim())
}

function positive(value: string, label: string) {
  const amount = money(value, label)
  if (amount.lte(0)) {
    throw new CashBankError(`${label} must be greater than zero`)
  }
  return amount
}

const debitLine = (
  ledgerAccountId: string,
  amount: Decimal,
): LedgerLineInput => ({
  ledgerAccountId,
  debit: amount.toFixed(2),
  credit: '0.00',
})

const creditLine = (
  ledgerAccountId: string,
  amount: Decimal,
): LedgerLineInput => ({
  ledgerAccountId,
  debit: '0.00',
  credit: amount.toFixed(2),
})

/** Debit less credit per ledger. */
export async function ledgerNets(
  posting: LedgerPostingRepository,
  companyId: string,
): Promise<Map<string, Decimal>> {
  const nets = new Map<string, Decimal>()
  if (posting.sumByAccount) {
    for (const [id, sums] of await posting.sumByAccount(companyId)) {
      nets.set(id, new Decimal(sums.debit).minus(sums.credit))
    }
    return nets
  }
  for (const entry of await posting.listByCompanyId(companyId)) {
    for (const line of entry.lines) {
      nets.set(
        line.ledgerAccountId,
        (nets.get(line.ledgerAccountId) ?? new Decimal(0))
          .plus(line.debit)
          .minus(line.credit),
      )
    }
  }
  return nets
}

/** Finds a cash or bank ledger money can move through, or explains why not. */
export async function requireCashOrBankLedger(
  deps: Pick<CashBankDependencies, 'ledgers'>,
  companyId: string,
  ledgerAccountId: string,
) {
  const account = (await deps.ledgers.listByCompanyId(companyId)).find(
    (row) => row.id === ledgerAccountId,
  )
  if (!account || !isCashOrBankLedger(account)) {
    throw new CashBankError('Choose cash or one of your bank accounts')
  }
  return account
}

const SERIES: Record<CashBankEntryKind, string> = {
  transfer: 'TRF',
  adjustment: 'ADJ',
  loan_opening: 'LOAN',
  loan_additional: 'LOAN',
  loan_repayment: 'LOAN',
  loan_fee: 'LOAN',
  other_income: 'INC',
}

/** A number in the financial year the date falls in. */
export async function allocateEntryNumber(
  deps: Pick<CashBankDependencies, 'sequences' | 'financialYears'>,
  input: { companyId: string; date: string; series: string },
) {
  const years = await deps.financialYears.listByCompanyId(input.companyId)
  const year =
    years.find(
      (row) => row.startDate <= input.date && input.date <= row.endDate,
    ) ??
    years.find((row) => row.isActive) ??
    years.at(0)
  if (!year) throw new CashBankError('Set up a financial year first')
  return nextDocumentNumber(deps.sequences, {
    companyId: input.companyId,
    financialYearId: year.id,
    voucherType: input.series,
    series: input.series,
    padLength: 4,
  })
}

async function postEntry(
  deps: CashBankDependencies,
  input: Pick<
    CashBankEntryRecord,
    'companyId' | 'kind' | 'entryDate' | 'fromAccountId' | 'toAccountId'
  > & {
    loanAccountId?: string
    amount: Decimal
    interest?: Decimal
    reason?: string
    narration?: string
    voucherType: VoucherType
    label: string
    lines: Array<LedgerLineInput>
  },
): Promise<CashBankEntryRecord> {
  const entryNumber = await allocateEntryNumber(deps, {
    companyId: input.companyId,
    date: input.entryDate,
    series: SERIES[input.kind],
  })
  const note = input.narration?.trim() ?? ''
  const entry = await postLedgerEntry(deps.posting, {
    companyId: input.companyId,
    entryDate: input.entryDate,
    narration: `${input.label} ${entryNumber}${note ? `: ${note}` : ''}`,
    voucherType: input.voucherType,
    lines: input.lines,
  })
  return deps.cashBank.saveEntry({
    id: crypto.randomUUID(),
    companyId: input.companyId,
    entryNumber,
    kind: input.kind,
    entryDate: input.entryDate,
    fromAccountId: input.fromAccountId,
    toAccountId: input.toAccountId,
    loanAccountId: input.loanAccountId ?? null,
    amount: input.amount.toFixed(2),
    interestAmount: (input.interest ?? new Decimal(0)).toFixed(2),
    reason: input.reason ?? '',
    narration: note,
    status: 'posted',
    ledgerEntryId: entry.id,
    cancelLedgerEntryId: null,
    createdAt: new Date(),
  })
}

export type SaveBankAccountInput = {
  companyId: string
  /** The account to change; leave out to add one. */
  ledgerAccountId?: string
  name: string
  accountNumber?: string
  ifsc?: string
  upiId?: string
  openingBalance?: string
  /** The opening balance is an overdraft: money owed to the bank. */
  overdrawn?: boolean
  openingDate: string
}

function bankDetails(input: SaveBankAccountInput) {
  const name = input.name.trim()
  if (!name) throw new CashBankError('Enter a name for the bank account')
  const accountNumber = (input.accountNumber ?? '').replace(/\s/g, '')
  if (accountNumber && !isValidAccountNumber(accountNumber)) {
    throw new CashBankError('Account number must be 6 to 20 letters or digits')
  }
  const ifsc = (input.ifsc ?? '').trim().toUpperCase()
  if (ifsc && !isValidIfsc(ifsc)) {
    throw new CashBankError('Enter a valid IFSC, like HDFC0001234')
  }
  const upiId = (input.upiId ?? '').trim()
  if (upiId && !isValidUpiId(upiId)) {
    throw new CashBankError('Enter a valid UPI ID, like yourshop@okhdfc')
  }
  const balance = money(input.openingBalance?.trim() || '0', 'Opening balance')
  return {
    name,
    accountNumber,
    ifsc,
    upiId,
    openingBalance: (input.overdrawn ? balance.neg() : balance).toFixed(2),
  }
}

function postOpening(
  deps: CashBankDependencies,
  input: {
    companyId: string
    date: string
    name: string
    ledgerAccountId: string
    openingAccountId: string
    balance: Decimal
  },
) {
  const amount = input.balance.abs()
  const [to, from] = input.balance.isPositive()
    ? [input.ledgerAccountId, input.openingAccountId]
    : [input.openingAccountId, input.ledgerAccountId]
  return postLedgerEntry(deps.posting, {
    companyId: input.companyId,
    entryDate: input.date,
    narration: `Opening balance: ${input.name}`,
    voucherType: 'journal',
    lines: [debitLine(to, amount), creditLine(from, amount)],
  })
}

/**
 * Adds or changes a bank account. A new one gets its own ledger; the built-in
 * Bank ledger can be given details too. Changing the opening balance reverses
 * the old opening entry and posts the new one.
 */
export async function saveBankAccount(
  deps: CashBankDependencies,
  input: SaveBankAccountInput,
): Promise<BankAccountRecord> {
  const details = bankDetails(input)
  const ledgers = await deps.ledgers.listByCompanyId(input.companyId)
  let ledger = input.ledgerAccountId
    ? ledgers.find((row) => row.id === input.ledgerAccountId)
    : undefined
  if (
    input.ledgerAccountId &&
    (!ledger || (ledger.accountGroup !== 'bank' && ledger.systemKey !== 'bank'))
  ) {
    throw new CashBankError('Bank account not found')
  }

  if (!ledger) {
    ledger = await createGroupLedger(deps.ledgers, {
      companyId: input.companyId,
      group: 'bank',
      name: details.name,
    })
  } else if (ledger.name !== details.name) {
    assertLedgerNameFree(ledgers, details.name, ledger.id)
    await deps.ledgers.rename(input.companyId, ledger.id, details.name)
  }

  const ledgerAccountId = ledger.id
  const existing = (await deps.cashBank.listBankAccounts(input.companyId)).find(
    (row) => row.ledgerAccountId === ledgerAccountId,
  )
  let openingLedgerEntryId = existing?.openingLedgerEntryId ?? null
  const openingChanged =
    details.openingBalance !== (existing?.openingBalance ?? '0.00') ||
    (openingLedgerEntryId !== null &&
      existing?.openingDate !== input.openingDate)
  if (openingChanged) {
    if (openingLedgerEntryId) {
      await reverseLedgerEntry(deps.posting, {
        companyId: input.companyId,
        entryId: openingLedgerEntryId,
        narration: `Changed opening balance: ${details.name}`,
      })
      openingLedgerEntryId = null
    }
    const balance = new Decimal(details.openingBalance)
    if (!balance.isZero()) {
      const opening = await ensureSystemLedger(
        deps.ledgers,
        input.companyId,
        'opening_balance',
      )
      const entry = await postOpening(deps, {
        companyId: input.companyId,
        date: input.openingDate,
        name: details.name,
        ledgerAccountId,
        openingAccountId: opening.id,
        balance,
      })
      openingLedgerEntryId = entry.id
    }
  }

  const now = new Date()
  return deps.cashBank.saveBankAccount({
    ...details,
    id: existing?.id ?? crypto.randomUUID(),
    companyId: input.companyId,
    ledgerAccountId,
    openingDate: input.openingDate,
    openingLedgerEntryId,
    status: 'active',
    createdAt: existing?.createdAt ?? now,
    updatedAt: now,
  })
}

/**
 * Takes a bank account off the lists. Its opening balance is reversed when
 * nothing else was posted; otherwise the account must be empty first.
 */
export async function removeBankAccount(
  deps: CashBankDependencies,
  input: { companyId: string; ledgerAccountId: string },
): Promise<BankAccountRecord> {
  const account = (await deps.cashBank.listBankAccounts(input.companyId)).find(
    (row) =>
      row.ledgerAccountId === input.ledgerAccountId && row.status === 'active',
  )
  const ledger = (await deps.ledgers.listByCompanyId(input.companyId)).find(
    (row) => row.id === input.ledgerAccountId,
  )
  if (!account || ledger?.accountGroup !== 'bank') {
    throw new CashBankError('Bank account not found')
  }
  const net =
    (await ledgerNets(deps.posting, input.companyId)).get(ledger.id) ??
    new Decimal(0)
  let openingLedgerEntryId = account.openingLedgerEntryId
  if (!net.isZero()) {
    if (!openingLedgerEntryId || !net.equals(account.openingBalance)) {
      throw new CashBankError(
        `${account.name} still has a balance of ₹${net.toFixed(2)}. Transfer it first`,
      )
    }
    await reverseLedgerEntry(deps.posting, {
      companyId: input.companyId,
      entryId: openingLedgerEntryId,
      narration: `Removed bank account: ${account.name}`,
    })
    openingLedgerEntryId = null
  }
  return deps.cashBank.saveBankAccount({
    ...account,
    openingBalance: openingLedgerEntryId ? account.openingBalance : '0.00',
    openingLedgerEntryId,
    status: 'removed',
    updatedAt: new Date(),
  })
}

export type CashBankAccountView = {
  ledgerAccountId: string
  type: 'cash' | 'bank'
  name: string
  balance: string
  accountNumber: string
  ifsc: string
  upiId: string
  openingBalance: string
  openingDate: string | null
  /** The built-in Bank ledger cannot be removed. */
  isBuiltIn: boolean
}

/**
 * Cash and every bank account with its balance. The built-in Bank ledger is
 * left out once other accounts exist and nothing was ever put in it.
 */
export async function listCashBankAccounts(
  deps: Pick<CashBankDependencies, 'cashBank' | 'ledgers' | 'posting'>,
  companyId: string,
): Promise<Array<CashBankAccountView>> {
  const [ledgers, accounts, nets] = await Promise.all([
    deps.ledgers.listByCompanyId(companyId),
    deps.cashBank.listBankAccounts(companyId),
    ledgerNets(deps.posting, companyId),
  ])
  const detailsByLedger = new Map(
    accounts.map((row) => [row.ledgerAccountId, row]),
  )
  const hasAdded = ledgers.some(
    (row) =>
      row.accountGroup === 'bank' &&
      detailsByLedger.get(row.id)?.status === 'active',
  )
  return ledgers
    .filter(isCashOrBankLedger)
    .filter((ledger) => {
      if (detailsByLedger.get(ledger.id)?.status === 'removed') return false
      if (ledger.systemKey !== 'bank') return true
      return !hasAdded || nets.has(ledger.id) || detailsByLedger.has(ledger.id)
    })
    .sort((left, right) => left.code.localeCompare(right.code))
    .map((ledger) => {
      const details = detailsByLedger.get(ledger.id)
      return {
        ledgerAccountId: ledger.id,
        type: ledger.systemKey === 'cash' ? 'cash' : 'bank',
        name: ledger.name,
        balance: (nets.get(ledger.id) ?? new Decimal(0)).toFixed(2),
        accountNumber: details?.accountNumber ?? '',
        ifsc: details?.ifsc ?? '',
        upiId: details?.upiId ?? '',
        openingBalance: details?.openingBalance ?? '0.00',
        openingDate: details?.openingDate ?? null,
        isBuiltIn: ledger.isSystem,
      }
    })
}

export type TransferInput = {
  companyId: string
  fromAccountId: string
  toAccountId: string
  amount: string
  entryDate: string
  narration?: string
}

/** Moves money between cash and bank accounts, or between two banks. */
export async function postTransfer(
  deps: CashBankDependencies,
  input: TransferInput,
): Promise<CashBankEntryRecord> {
  const amount = positive(input.amount, 'Amount')
  if (input.fromAccountId === input.toAccountId) {
    throw new CashBankError('Choose two different accounts')
  }
  const from = await requireCashOrBankLedger(
    deps,
    input.companyId,
    input.fromAccountId,
  )
  const to = await requireCashOrBankLedger(
    deps,
    input.companyId,
    input.toAccountId,
  )
  return postEntry(deps, {
    companyId: input.companyId,
    kind: 'transfer',
    entryDate: input.entryDate,
    fromAccountId: from.id,
    toAccountId: to.id,
    amount,
    narration: input.narration,
    voucherType: 'contra',
    label: 'Transfer',
    lines: [debitLine(to.id, amount), creditLine(from.id, amount)],
  })
}

/** Money received that is not a sale, such as rent or commission. */
export async function postOtherIncome(
  deps: CashBankDependencies,
  input: {
    companyId: string
    categoryId: string
    accountId: string
    amount: string
    entryDate: string
    narration?: string
  },
): Promise<CashBankEntryRecord> {
  const amount = positive(input.amount, 'Amount')
  const category = (await deps.ledgers.listByCompanyId(input.companyId)).find(
    (row) => row.id === input.categoryId,
  )
  // Sales and other ledgers the app posts to by itself are not offered.
  if (category?.accountType !== 'income' || category.systemKey) {
    throw new CashBankError('Choose an income category')
  }
  const into = await requireCashOrBankLedger(
    deps,
    input.companyId,
    input.accountId,
  )
  return postEntry(deps, {
    companyId: input.companyId,
    kind: 'other_income',
    entryDate: input.entryDate,
    fromAccountId: category.id,
    toAccountId: into.id,
    amount,
    narration: input.narration,
    voucherType: 'receipt',
    label: 'Other income',
    lines: [debitLine(into.id, amount), creditLine(category.id, amount)],
  })
}

export const ADJUSTMENT_REASONS = {
  add: {
    owner_capital: 'Owner put money in',
    opening_balance: 'Already had this money',
    cash_difference: 'Extra found on counting',
  },
  reduce: {
    owner_drawings: 'Owner took money out',
    opening_balance: 'Opening amount was less',
    cash_difference: 'Short on counting',
  },
} as const satisfies Record<
  'add' | 'reduce',
  Partial<Record<LedgerAccountSystemKey, string>>
>

export type AdjustBalanceInput = {
  companyId: string
  accountId: string
  direction: 'add' | 'reduce'
  reason: string
  amount: string
  entryDate: string
  narration?: string
}

/** Adds or takes out money for a reason that decides the other ledger. */
export async function adjustBalance(
  deps: CashBankDependencies,
  input: AdjustBalanceInput,
): Promise<CashBankEntryRecord> {
  const amount = positive(input.amount, 'Amount')
  const account = await requireCashOrBankLedger(
    deps,
    input.companyId,
    input.accountId,
  )
  if (!Object.hasOwn(ADJUSTMENT_REASONS[input.direction], input.reason)) {
    throw new CashBankError('Choose a reason')
  }
  const other = await ensureSystemLedger(
    deps.ledgers,
    input.companyId,
    input.reason as LedgerAccountSystemKey,
  )
  const [to, from] =
    input.direction === 'add' ? [account, other] : [other, account]
  return postEntry(deps, {
    companyId: input.companyId,
    kind: 'adjustment',
    entryDate: input.entryDate,
    fromAccountId: from.id,
    toAccountId: to.id,
    amount,
    reason: input.reason,
    narration: input.narration,
    voucherType: 'journal',
    label: input.direction === 'add' ? 'Added' : 'Reduced',
    lines: [debitLine(to.id, amount), creditLine(from.id, amount)],
  })
}

/** Undoes a transfer, adjustment or loan entry with a reversing entry. */
export async function cancelCashBankEntry(
  deps: CashBankDependencies,
  input: { companyId: string; entryId: string },
): Promise<CashBankEntryRecord> {
  const entry = await deps.cashBank.lockEntry(input.companyId, input.entryId)
  if (!entry) throw new CashBankError('Entry not found')
  if (entry.status === 'cancelled') {
    throw new CashBankError(`${entry.entryNumber} is already cancelled`)
  }
  if (entry.kind === 'loan_opening') {
    throw new CashBankError('Delete the loan to undo its opening amount')
  }
  if (entry.kind === 'loan_additional' && entry.loanAccountId) {
    const loan = await requireLoan(deps, input.companyId, entry.loanAccountId)
    if ((await loanBalance(deps, loan)).lt(entry.amount)) {
      throw new CashBankError(
        'This amount is already repaid. Cancel the repayments first',
      )
    }
  }
  return cancelEntry(deps, entry)
}

async function cancelEntry(
  deps: CashBankDependencies,
  entry: CashBankEntryRecord,
) {
  const reverse = await reverseLedgerEntry(deps.posting, {
    companyId: entry.companyId,
    entryId: entry.ledgerEntryId,
    narration: `Cancelled ${entry.entryNumber}`,
  })
  return deps.cashBank.saveEntry({
    ...entry,
    status: 'cancelled',
    cancelLedgerEntryId: reverse.id,
  })
}

async function requireLoan(
  deps: CashBankDependencies,
  companyId: string,
  loanId: string,
) {
  const loan = await deps.cashBank.lockLoan(companyId, loanId)
  if (!loan || loan.status === 'removed') {
    throw new CashBankError('Loan not found')
  }
  return loan
}

/** What is still owed. */
async function loanBalance(
  deps: Pick<CashBankDependencies, 'posting'>,
  loan: LoanAccountRecord,
) {
  const net = (await ledgerNets(deps.posting, loan.companyId)).get(
    loan.ledgerAccountId,
  )
  return (net ?? new Decimal(0)).neg()
}

export type LoanDetailsInput = {
  name: string
  lender?: string
  accountNumber?: string
  description?: string
  interestRate?: string
  termMonths?: number | null
}

function loanDetails(input: LoanDetailsInput) {
  const name = input.name.trim()
  if (!name) throw new CashBankError('Enter a name for the loan')
  const interestRate = input.interestRate?.trim() ?? ''
  if (
    interestRate &&
    (!/^\d+(\.\d{1,2})?$/.test(interestRate) ||
      new Decimal(interestRate).gt(100))
  ) {
    throw new CashBankError('Interest rate must be between 0 and 100')
  }
  const termMonths = input.termMonths ?? null
  if (
    termMonths !== null &&
    (!Number.isInteger(termMonths) || termMonths < 1)
  ) {
    throw new CashBankError('Term must be a whole number of months')
  }
  return {
    name,
    lender: input.lender?.trim() ?? '',
    accountNumber: input.accountNumber?.trim() ?? '',
    description: input.description?.trim() ?? '',
    interestRate,
    termMonths,
  }
}

export type CreateLoanInput = LoanDetailsInput & {
  companyId: string
  openingBalance: string
  openingDate: string
  /** Where the money arrived; leave out for a loan that was already running. */
  receivedIntoAccountId?: string
  processingFee?: string
  feePaidFromAccountId?: string
}

export async function createLoan(
  deps: CashBankDependencies,
  input: CreateLoanInput,
): Promise<LoanAccountRecord> {
  const details = loanDetails(input)
  const amount = positive(input.openingBalance, 'Loan amount')
  const fee = money(input.processingFee?.trim() || '0', 'Processing fee')
  if (input.receivedIntoAccountId) {
    await requireCashOrBankLedger(
      deps,
      input.companyId,
      input.receivedIntoAccountId,
    )
  }
  const against =
    input.receivedIntoAccountId ??
    (await ensureSystemLedger(deps.ledgers, input.companyId, 'opening_balance'))
      .id
  if (fee.gt(0) && !input.feePaidFromAccountId) {
    throw new CashBankError('Choose where the processing fee was paid from')
  }
  const ledger = await createGroupLedger(deps.ledgers, {
    companyId: input.companyId,
    group: 'loan',
    name: details.name,
  })
  const now = new Date()
  const loan = await deps.cashBank.saveLoan({
    ...details,
    id: crypto.randomUUID(),
    companyId: input.companyId,
    ledgerAccountId: ledger.id,
    openingBalance: amount.toFixed(2),
    openingDate: input.openingDate,
    status: 'active',
    createdAt: now,
    updatedAt: now,
  })
  await postEntry(deps, {
    companyId: input.companyId,
    kind: 'loan_opening',
    entryDate: input.openingDate,
    fromAccountId: ledger.id,
    toAccountId: against,
    loanAccountId: loan.id,
    amount,
    voucherType: input.receivedIntoAccountId ? 'receipt' : 'journal',
    label: 'Loan taken',
    narration: details.name,
    lines: [debitLine(against, amount), creditLine(ledger.id, amount)],
  })
  if (fee.gt(0)) {
    await postLoanFee(deps, {
      companyId: input.companyId,
      loanId: loan.id,
      amount: fee.toFixed(2),
      accountId: input.feePaidFromAccountId!,
      entryDate: input.openingDate,
    })
  }
  return loan
}

export async function updateLoan(
  deps: CashBankDependencies,
  input: LoanDetailsInput & { companyId: string; loanId: string },
): Promise<LoanAccountRecord> {
  const details = loanDetails(input)
  const loan = await requireLoan(deps, input.companyId, input.loanId)
  if (details.name !== loan.name) {
    assertLedgerNameFree(
      await deps.ledgers.listByCompanyId(input.companyId),
      details.name,
      loan.ledgerAccountId,
    )
    await deps.ledgers.rename(
      input.companyId,
      loan.ledgerAccountId,
      details.name,
    )
  }
  return deps.cashBank.saveLoan({ ...loan, ...details, updatedAt: new Date() })
}

type LoanEntryInput = {
  companyId: string
  loanId: string
  /** The cash or bank account the money moves through. */
  accountId: string
  entryDate: string
  narration?: string
}

async function loanForEntry(deps: CashBankDependencies, input: LoanEntryInput) {
  const loan = await requireLoan(deps, input.companyId, input.loanId)
  await requireCashOrBankLedger(deps, input.companyId, input.accountId)
  if (input.entryDate < loan.openingDate) {
    throw new CashBankError('Date is before the loan started')
  }
  return loan
}

/** Pays an instalment: principal lowers the loan, interest is an expense. */
export async function postLoanRepayment(
  deps: CashBankDependencies,
  input: LoanEntryInput & { principal: string; interest?: string },
): Promise<CashBankEntryRecord> {
  const principal = money(input.principal.trim() || '0', 'Principal')
  const interest = money(input.interest?.trim() || '0', 'Interest')
  const total = principal.plus(interest)
  if (total.lte(0)) {
    throw new CashBankError('Enter the principal or interest paid')
  }
  const loan = await loanForEntry(deps, input)
  const balance = await loanBalance(deps, loan)
  if (principal.gt(balance)) {
    throw new CashBankError(
      `Principal is more than the ₹${balance.toFixed(2)} still to repay`,
    )
  }
  const lines: Array<LedgerLineInput> = []
  if (principal.gt(0)) lines.push(debitLine(loan.ledgerAccountId, principal))
  if (interest.gt(0)) {
    const ledger = await ensureSystemLedger(
      deps.ledgers,
      input.companyId,
      'loan_interest',
    )
    lines.push(debitLine(ledger.id, interest))
  }
  lines.push(creditLine(input.accountId, total))
  return postEntry(deps, {
    companyId: input.companyId,
    kind: 'loan_repayment',
    entryDate: input.entryDate,
    fromAccountId: input.accountId,
    toAccountId: loan.ledgerAccountId,
    loanAccountId: loan.id,
    amount: total,
    interest,
    narration: input.narration || loan.name,
    voucherType: 'payment',
    label: 'Loan repayment',
    lines,
  })
}

export async function postAdditionalLoan(
  deps: CashBankDependencies,
  input: LoanEntryInput & { amount: string },
): Promise<CashBankEntryRecord> {
  const amount = positive(input.amount, 'Amount')
  const loan = await loanForEntry(deps, input)
  return postEntry(deps, {
    companyId: input.companyId,
    kind: 'loan_additional',
    entryDate: input.entryDate,
    fromAccountId: loan.ledgerAccountId,
    toAccountId: input.accountId,
    loanAccountId: loan.id,
    amount,
    narration: input.narration || loan.name,
    voucherType: 'receipt',
    label: 'More loan taken',
    lines: [
      debitLine(input.accountId, amount),
      creditLine(loan.ledgerAccountId, amount),
    ],
  })
}

/** Processing fee, penalty or other charge on a loan. */
export async function postLoanFee(
  deps: CashBankDependencies,
  input: LoanEntryInput & { amount: string },
): Promise<CashBankEntryRecord> {
  const amount = positive(input.amount, 'Amount')
  const loan = await loanForEntry(deps, input)
  const charges = await ensureSystemLedger(
    deps.ledgers,
    input.companyId,
    'loan_charges',
  )
  return postEntry(deps, {
    companyId: input.companyId,
    kind: 'loan_fee',
    entryDate: input.entryDate,
    fromAccountId: input.accountId,
    toAccountId: charges.id,
    loanAccountId: loan.id,
    amount,
    narration: input.narration || loan.name,
    voucherType: 'payment',
    label: 'Loan charges',
    lines: [debitLine(charges.id, amount), creditLine(input.accountId, amount)],
  })
}

/** Deletes a loan: every entry on it is reversed. */
export async function removeLoan(
  deps: CashBankDependencies,
  input: { companyId: string; loanId: string },
): Promise<LoanAccountRecord> {
  const loan = await requireLoan(deps, input.companyId, input.loanId)
  const entries = await deps.cashBank.listEntries(input.companyId, {
    loanAccountId: loan.id,
  })
  for (const { id } of entries.filter((row) => row.status === 'posted')) {
    const entry = await deps.cashBank.lockEntry(input.companyId, id)
    if (entry?.status === 'posted') await cancelEntry(deps, entry)
  }
  return deps.cashBank.saveLoan({
    ...loan,
    status: 'removed',
    updatedAt: new Date(),
  })
}

export type LoanAccountView = LoanAccountRecord & {
  balance: string
  principalPaid: string
  interestPaid: string
  charges: string
}

export async function listLoanAccounts(
  deps: Pick<CashBankDependencies, 'cashBank' | 'posting'>,
  companyId: string,
): Promise<Array<LoanAccountView>> {
  const [loans, entries, nets] = await Promise.all([
    deps.cashBank.listLoans(companyId),
    deps.cashBank.listEntries(companyId),
    ledgerNets(deps.posting, companyId),
  ])
  return loans
    .filter((loan) => loan.status === 'active')
    .map((loan) => {
      const sum = (
        kind: CashBankEntryKind,
        value: (entry: CashBankEntryRecord) => Decimal.Value,
      ) =>
        entries
          .filter(
            (entry) =>
              entry.loanAccountId === loan.id &&
              entry.status === 'posted' &&
              entry.kind === kind,
          )
          .reduce((total, entry) => total.plus(value(entry)), new Decimal(0))
      const interest = sum('loan_repayment', (entry) => entry.interestAmount)
      return {
        ...loan,
        balance: (nets.get(loan.ledgerAccountId) ?? new Decimal(0))
          .neg()
          .plus(0)
          .toFixed(2),
        principalPaid: sum('loan_repayment', (entry) => entry.amount)
          .minus(interest)
          .toFixed(2),
        interestPaid: interest.toFixed(2),
        charges: sum('loan_fee', (entry) => entry.amount).toFixed(2),
      }
    })
}

export type LoanStatementRow = {
  id: string
  entryNumber: string
  /** `journal` is an entry the accountant posted straight to the loan. */
  kind: CashBankEntryKind | 'journal'
  entryDate: string
  amount: string
  interestAmount: string
  /** Signed change in what is owed. */
  principal: string
  /** The cash or bank account used; blank when the loan was already running. */
  accountName: string
  narration: string
  balance: string
}

/** The loan's posted entries, oldest first, with what was owed after each. */
export async function buildLoanStatement(
  deps: Pick<CashBankDependencies, 'cashBank' | 'ledgers' | 'posting'>,
  input: { companyId: string; loanId: string },
): Promise<Array<LoanStatementRow>> {
  const loan = (await deps.cashBank.listLoans(input.companyId)).find(
    (row) => row.id === input.loanId,
  )
  if (!loan) throw new CashBankError('Loan not found')
  const [entries, ledgers, postings] = await Promise.all([
    deps.cashBank.listEntries(input.companyId, { loanAccountId: loan.id }),
    deps.ledgers.listByCompanyId(input.companyId),
    deps.posting.listEntriesByAccount
      ? deps.posting.listEntriesByAccount(
          input.companyId,
          loan.ledgerAccountId,
          { endDate: '9999-12-31' },
        )
      : deps.posting.listByCompanyId(input.companyId),
  ])
  const names = new Map(
    ledgers.filter(isCashOrBankLedger).map((row) => [row.id, row.name]),
  )
  const own = new Set(
    entries.flatMap((entry) => [
      entry.ledgerEntryId,
      entry.cancelLedgerEntryId,
    ]),
  )
  const rows = [
    ...entries
      .filter((entry) => entry.status === 'posted')
      .map((entry) => {
        const principal =
          entry.kind === 'loan_fee'
            ? new Decimal(0)
            : new Decimal(entry.amount).minus(entry.interestAmount)
        return {
          id: entry.id,
          entryNumber: entry.entryNumber,
          kind: entry.kind,
          entryDate: entry.entryDate,
          amount: entry.amount,
          interestAmount: entry.interestAmount,
          change: entry.kind === 'loan_repayment' ? principal.neg() : principal,
          accountName:
            names.get(entry.toAccountId) ??
            names.get(entry.fromAccountId) ??
            '',
          narration: entry.narration === loan.name ? '' : entry.narration,
          createdAt: entry.createdAt,
        }
      }),
    ...postings.flatMap((posting) => {
      if (own.has(posting.id)) return []
      const change = posting.lines
        .filter((line) => line.ledgerAccountId === loan.ledgerAccountId)
        .reduce(
          (sum, line) => sum.plus(line.credit).minus(line.debit),
          new Decimal(0),
        )
      if (change.isZero()) return []
      return [
        {
          id: posting.id,
          entryNumber: '',
          kind: 'journal' as const,
          entryDate: posting.entryDate,
          amount: change.abs().toFixed(2),
          interestAmount: '0.00',
          change,
          accountName: '',
          narration: posting.narration,
          createdAt: posting.createdAt,
        },
      ]
    }),
  ].sort(
    (left, right) =>
      left.entryDate.localeCompare(right.entryDate) ||
      left.createdAt.getTime() - right.createdAt.getTime() ||
      left.entryNumber.localeCompare(right.entryNumber),
  )
  let balance = new Decimal(0)
  return rows.map(({ change, createdAt: _createdAt, ...row }) => {
    balance = balance.plus(change)
    return {
      ...row,
      principal: change.toFixed(2),
      balance: balance.toFixed(2),
    }
  })
}
