import Decimal from 'decimal.js'

import { buildAccountLedger } from '#/features/accounting/account-ledger-service.ts'
import {
  ADJUSTMENT_REASONS,
  requireCashOrBankLedger,
} from '#/features/banking/cash-bank-service.ts'

import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type {
  LedgerPostingRepository,
  VoucherType,
} from '#/features/accounting/posting-engine.ts'
import type {
  CashBankEntryKind,
  CashBankEntryRecord,
  CashBankRepository,
} from '#/features/banking/cash-bank-service.ts'
import type { ExpenseRepository } from '#/features/expenses/expense-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type { PaymentVoucherRepository } from '#/features/payments/payment-voucher-service.ts'

export type TransactionSource = {
  /** What to cancel; a cheque is reopened instead. */
  kind: 'entry' | 'voucher' | 'expense' | 'cheque' | 'opening' | 'other'
  id: string
}

export type AccountTransactionRow = {
  ledgerEntryId: string
  date: string
  type: string
  number: string
  details: string
  moneyIn: string
  moneyOut: string
  balance: string
  source: TransactionSource
}

export type AccountTransactions = {
  ledgerAccountId: string
  name: string
  /** What the account held before `from`. */
  broughtForward: string
  moneyIn: string
  moneyOut: string
  balance: string
  /** Oldest first. */
  rows: Array<AccountTransactionRow>
}

const ENTRY_TYPES: Record<CashBankEntryKind, string> = {
  transfer: 'Transfer',
  adjustment: 'Adjustment',
  loan_opening: 'Loan received',
  loan_additional: 'Loan received',
  loan_repayment: 'Loan repayment',
  loan_fee: 'Loan charges',
  other_income: 'Other income',
}

const VOUCHER_TYPES: Record<VoucherType, string> = {
  journal: 'Journal',
  payment: 'Payment',
  receipt: 'Receipt',
  contra: 'Transfer',
  sales: 'Sale',
  purchase: 'Purchase',
}

function entryDetails(
  entry: CashBankEntryRecord,
  accountId: string,
  accountNames: Map<string, string>,
) {
  if (entry.kind === 'transfer') {
    const out = entry.fromAccountId === accountId
    const other = out ? entry.toAccountId : entry.fromAccountId
    const label = `${out ? 'To' : 'From'} ${accountNames.get(other) ?? 'another account'}`
    return entry.narration ? `${label} · ${entry.narration}` : label
  }
  if (entry.kind === 'adjustment') {
    const reasons: Record<string, string> =
      entry.toAccountId === accountId
        ? ADJUSTMENT_REASONS.add
        : ADJUSTMENT_REASONS.reduce
    const label = reasons[entry.reason] ?? ''
    return entry.narration ? `${label} · ${entry.narration}` : label
  }
  if (entry.kind === 'other_income') {
    const category = accountNames.get(entry.fromAccountId) ?? ''
    return entry.narration ? `${category} · ${entry.narration}` : category
  }
  return entry.narration
}

/**
 * Everything that moved through a cash or bank account, read from its ledger
 * so the page always agrees with the trial balance. An entry and the entry
 * that undid it are both left out: together they are zero on the same day.
 */
export async function buildAccountTransactions(
  deps: {
    cashBank: CashBankRepository
    ledgers: LedgerAccountRepository
    postings: LedgerPostingRepository
    vouchers: PaymentVoucherRepository
    expenses: ExpenseRepository
    parties: PartyRepository
  },
  input: {
    companyId: string
    ledgerAccountId: string
    from?: string
    to?: string
  },
): Promise<AccountTransactions> {
  const { companyId, ledgerAccountId } = input
  const account = await requireCashOrBankLedger(
    deps,
    companyId,
    ledgerAccountId,
  )
  const [ledger, ledgers, bankAccounts, entries, vouchers, expenses, parties] =
    await Promise.all([
      buildAccountLedger(deps, {
        companyId,
        ledgerAccountId,
        from: '0000-01-01',
        to: input.to ?? '9999-12-31',
      }),
      deps.ledgers.listByCompanyId(companyId),
      deps.cashBank.listBankAccounts(companyId),
      deps.cashBank.listEntries(companyId),
      deps.vouchers.listByCompanyId(companyId),
      deps.expenses.listByCompanyId(companyId, { includeCancelled: true }),
      deps.parties.listByCompanyId(companyId),
    ])

  const accountNames = new Map(ledgers.map((row) => [row.id, row.name]))
  const partyNames = new Map(parties.map((row) => [row.id, row.name]))
  const hidden = new Set<string>()
  const known = new Map<
    string,
    Pick<AccountTransactionRow, 'type' | 'number' | 'details' | 'source'>
  >()

  for (const entry of entries) {
    if (entry.cancelLedgerEntryId) {
      hidden.add(entry.ledgerEntryId).add(entry.cancelLedgerEntryId)
      continue
    }
    known.set(entry.ledgerEntryId, {
      type:
        entry.kind === 'loan_opening' && entry.fromAccountId === ledgerAccountId
          ? 'Loan'
          : ENTRY_TYPES[entry.kind],
      number: entry.entryNumber,
      details: entryDetails(entry, ledgerAccountId, accountNames),
      source: {
        kind: entry.kind === 'loan_opening' ? 'other' : 'entry',
        id: entry.id,
      },
    })
  }
  for (const voucher of vouchers) {
    const party = partyNames.get(voucher.partyId) ?? ''
    if (voucher.cancelLedgerEntryId) {
      hidden.add(voucher.ledgerEntryId).add(voucher.cancelLedgerEntryId)
      continue
    }
    known.set(voucher.ledgerEntryId, {
      type: voucher.kind === 'receipt' ? 'Payment received' : 'Payment made',
      number: voucher.voucherNumber,
      details: [party, voucher.reference].filter(Boolean).join(' · '),
      source: { kind: 'voucher', id: voucher.id },
    })
    if (voucher.cheque?.ledgerEntryId) {
      known.set(voucher.cheque.ledgerEntryId, {
        type:
          voucher.kind === 'receipt' ? 'Cheque deposited' : 'Cheque cleared',
        number: voucher.voucherNumber,
        details: [party, voucher.reference].filter(Boolean).join(' · '),
        source: { kind: 'cheque', id: voucher.id },
      })
    }
  }
  for (const expense of expenses) {
    if (expense.cancelLedgerEntryId) {
      hidden.add(expense.ledgerEntryId).add(expense.cancelLedgerEntryId)
      continue
    }
    const category = accountNames.get(expense.expenseAccountId) ?? 'Expense'
    known.set(expense.ledgerEntryId, {
      type: 'Expense',
      number: expense.expenseNumber,
      details:
        expense.narration === category
          ? category
          : `${category} · ${expense.narration}`,
      source: { kind: 'expense', id: expense.id },
    })
  }
  for (const bank of bankAccounts) {
    if (!bank.openingLedgerEntryId) continue
    known.set(bank.openingLedgerEntryId, {
      type: 'Opening balance',
      number: '',
      details: '',
      source: { kind: 'opening', id: bank.id },
    })
  }

  let broughtForward = new Decimal(0)
  let balance = new Decimal(0)
  let moneyIn = new Decimal(0)
  let moneyOut = new Decimal(0)
  const rows: Array<AccountTransactionRow> = []
  for (const row of ledger.rows) {
    if (hidden.has(row.entryId)) continue
    balance = balance.plus(row.debit).minus(row.credit)
    if (input.from && row.entryDate < input.from) {
      broughtForward = balance
      continue
    }
    moneyIn = moneyIn.plus(row.debit)
    moneyOut = moneyOut.plus(row.credit)
    rows.push({
      ledgerEntryId: row.entryId,
      date: row.entryDate,
      type: VOUCHER_TYPES[row.voucherType],
      number: '',
      details: row.narration,
      source: { kind: 'other', id: row.entryId },
      ...known.get(row.entryId),
      moneyIn: row.debit,
      moneyOut: row.credit,
      balance: balance.toFixed(2),
    })
  }

  return {
    ledgerAccountId: account.id,
    name: account.name,
    broughtForward: broughtForward.toFixed(2),
    moneyIn: moneyIn.toFixed(2),
    moneyOut: moneyOut.toFixed(2),
    balance: balance.toFixed(2),
    rows,
  }
}
