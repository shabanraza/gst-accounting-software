import Decimal from 'decimal.js'
import { afterEach, beforeEach, describe, expect, test } from 'vitest'

import { buildCashBook } from '#/features/accounting/cash-book-service.ts'
import { setupDefaultChartOfAccounts } from '#/features/accounting/chart-of-accounts.ts'
import {
  buildBalanceSheet,
  buildTrialBalance,
} from '#/features/accounting/financial-reports.ts'
import { InMemoryLedgerAccountRepository } from '#/features/accounting/ledger-account-store.ts'
import { postLedgerEntry } from '#/features/accounting/posting-engine.ts'
import { InMemoryLedgerPostingRepository } from '#/features/accounting/ledger-posting-store.ts'
import { createCashBankRouter } from '#/features/banking/cash-bank-router.ts'
import { InMemoryCashBankRepository } from '#/features/banking/cash-bank-store.ts'
import { createCompany } from '#/features/companies/company-service.ts'
import { InMemoryCompanyRepository } from '#/features/companies/company-store.ts'
import { InMemoryFinancialYearRepository } from '#/features/companies/financial-year-store.ts'
import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { InMemoryDashboardSummaryRepository } from '#/features/dashboard/dashboard-store.ts'
import { InMemoryDocumentSequenceRepository } from '#/features/documents/document-sequence-store.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { buildPartyStatement } from '#/features/parties/party-statement-service.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import { InMemoryAuditLogRepository } from '#/features/audit/audit-store.ts'
import { createPaymentsRouter } from '#/features/payments/payment-router.ts'
import { createExpensesRouter } from '#/features/expenses/expense-router.ts'
import { InMemoryExpenseRepository } from '#/features/expenses/expense-store.ts'
import { InMemoryRecurringInvoiceRepository } from '#/features/sales/recurring-invoice-store.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { InMemoryPartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-store.ts'
import { InMemoryPaymentVoucherRepository } from '#/features/payments/payment-voucher-store.ts'
import { InMemoryPurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { InMemorySalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

import type { PostingRepositories } from '#/features/accounting/posting-transaction.ts'
import type { TRPCContext } from '#/integrations/trpc/init.ts'

const userId = crypto.randomUUID()
const context: TRPCContext = {
  session: {
    user: { id: userId, email: 'user@example.com', name: 'Test User' },
    session: { id: crypto.randomUUID(), userId },
  },
  request: new Request('http://localhost/api/trpc'),
}

let companyId: string
let repositories: PostingRepositories
let ledgers: InMemoryLedgerAccountRepository
let companies: InMemoryCompanyRepository
let customerId: string
let supplierId: string
let caller: ReturnType<typeof makeCaller>
let cashId: string
let builtInBankId: string

function makeCaller(financialYears: InMemoryFinancialYearRepository) {
  const transaction = <T>(
    work: (repos: PostingRepositories) => Promise<T>,
  ): Promise<T> => work(repositories)
  const router = createTRPCRouter({
    cashBank: createCashBankRouter({
      transaction,
      cashBank: repositories.cashBank!,
      ledgers,
      postings: repositories.posting,
      financialYears,
      companies,
      vouchers: repositories.paymentVouchers,
      expenses: repositories.expenses,
      parties: repositories.parties,
    }),
    payments: createPaymentsRouter({
      transaction,
      vouchers: repositories.paymentVouchers,
      ledgers,
      financialYears,
    }),
    expenses: createExpensesRouter({
      transaction,
      expenses: repositories.expenses,
      ledgers,
      financialYears,
    }),
  })
  return router.createCaller(context)
}

beforeEach(async () => {
  resetMembershipRepositoryForTests()
  ledgers = new InMemoryLedgerAccountRepository()
  companies = new InMemoryCompanyRepository()
  const company = await createCompany(companies, {
    accountId: userId,
    legalName: 'Noor Traders',
    tradeName: 'Noor Traders',
    gstin: null,
    stateCode: '27',
    financialYearStart: '2026-04-01',
    businessType: 'retail',
  })
  companyId = company.id
  await membershipRepository.create({
    id: crypto.randomUUID(),
    companyId,
    userId,
    role: 'owner',
    createdAt: new Date(),
  })
  repositories = {
    invoices: new InMemorySalesInvoiceRepository(),
    bills: new InMemoryPurchaseBillRepository(),
    posting: new InMemoryLedgerPostingRepository(),
    stock: new InMemoryStockStore(),
    items: new InMemoryItemRepository(),
    parties: new InMemoryPartyRepository(),
    dashboard: new InMemoryDashboardSummaryRepository(),
    sequences: new InMemoryDocumentSequenceRepository(),
    paymentVouchers: new InMemoryPaymentVoucherRepository(),
    openingBalances: new InMemoryPartyOpeningBalanceRepository(),
    expenses: new InMemoryExpenseRepository(),
    recurringInvoices: new InMemoryRecurringInvoiceRepository(),
    creditDebitNotes: new InMemoryCreditDebitNoteRepository(),
    audit: new InMemoryAuditLogRepository(),
    ledgers,
    cashBank: new InMemoryCashBankRepository(),
  }
  const accounts = await setupDefaultChartOfAccounts(ledgers, {
    companyId,
    businessType: 'retail',
  })
  const idOf = (key: string) =>
    accounts.find((account) => account.systemKey === key)!.id
  cashId = idOf('cash')
  builtInBankId = idOf('bank')
  const financialYears = new InMemoryFinancialYearRepository()
  await financialYears.create({
    id: crypto.randomUUID(),
    companyId,
    startDate: '2026-04-01',
    endDate: '2027-03-31',
    isActive: true,
    createdAt: new Date(),
  })
  const party = {
    companyId,
    gstin: null,
    stateCode: '27',
    creditLimit: null,
    paymentTermsDays: 30,
    receivableAccountId: idOf('customer_receivable'),
    payableAccountId: idOf('supplier_payable'),
  }
  customerId = (
    await createParty(repositories.parties, {
      ...party,
      name: 'Asha Stores',
      partyType: 'customer',
    })
  ).id
  supplierId = (
    await createParty(repositories.parties, {
      ...party,
      name: 'Textile Mills',
      partyType: 'supplier',
    })
  ).id
  caller = makeCaller(financialYears)
})

const reportDeps = () => ({ ledgers, postings: repositories.posting })

/** Signed debit balance of a ledger in the trial balance. */
async function trial(match: { id?: string; key?: string }) {
  const accounts = await ledgers.listByCompanyId(companyId)
  const id = match.id ?? accounts.find((row) => row.systemKey === match.key)?.id
  const report = await buildTrialBalance(reportDeps(), companyId)
  const row = report.rows.find((entry) => entry.accountId === id)
  if (!row) return '0.00'
  return new Decimal(row.totalDebit).minus(row.totalCredit).toFixed(2)
}

/** After every test: books balance and each page agrees with them. */
afterEach(async () => {
  const report = await buildTrialBalance(reportDeps(), companyId)
  expect(report.totalDebit).toBe(report.totalCredit)

  const sheet = await buildBalanceSheet(reportDeps(), companyId)
  expect(sheet.totalAssets).toBe(
    new Decimal(sheet.totalLiabilities)
      .plus(sheet.totalEquity)
      .plus(sheet.netProfit)
      .toFixed(2),
  )

  const accounts = await caller.cashBank.accounts({ companyId })
  for (const account of accounts) {
    const page = await caller.cashBank.transactions({
      companyId,
      ledgerAccountId: account.ledgerAccountId,
    })
    expect(page.balance).toBe(account.balance)
    expect(await trial({ id: account.ledgerAccountId })).toBe(account.balance)
  }

  const loans = await caller.cashBank.loans({ companyId })
  for (const loan of loans) {
    const statement = await caller.cashBank.loanStatement({
      companyId,
      loanId: loan.id,
    })
    expect(statement.at(-1)?.balance).toBe(loan.balance)
    expect(
      new Decimal(await trial({ id: loan.ledgerAccountId })).neg().toFixed(2),
    ).toBe(loan.balance)
  }

  const cashBook = await buildCashBook(reportDeps(), companyId, {
    startDate: '2000-01-01',
    endDate: '2099-12-31',
  })
  const listed = accounts.reduce(
    (sum, account) => sum.plus(account.balance),
    new Decimal(0),
  )
  expect(cashBook.closingBalance).toBe(listed.toFixed(2))
})

async function addBank(
  name: string,
  overrides: Partial<
    Parameters<typeof caller.cashBank.saveBankAccount>[0]
  > = {},
) {
  return caller.cashBank.saveBankAccount({
    companyId,
    name,
    openingDate: '2026-04-01',
    ...overrides,
  })
}

const rowsOf = async (ledgerAccountId: string) =>
  (await caller.cashBank.transactions({ companyId, ledgerAccountId })).rows

describe('bank accounts', () => {
  test('lists cash and the built-in bank until an account is added', async () => {
    const names = async () =>
      (await caller.cashBank.accounts({ companyId })).map((row) => row.name)
    expect(await names()).toEqual(['Cash', 'Bank'])
    await addBank('HDFC Current')
    expect(await names()).toEqual(['Cash', 'HDFC Current'])
  })

  test('keeps the built-in bank listed when it has postings', async () => {
    await caller.payments.post({
      companyId,
      kind: 'receipt',
      partyId: customerId,
      voucherDate: '2026-06-01',
      mode: 'upi',
      cashBankAccountId: builtInBankId,
      amount: '500.00',
      allocations: [],
    })
    await addBank('HDFC Current')
    const accounts = await caller.cashBank.accounts({ companyId })
    expect(accounts.map((row) => [row.name, row.balance])).toEqual([
      ['Cash', '0.00'],
      ['Bank', '500.00'],
      ['HDFC Current', '0.00'],
    ])
  })

  test('an opening balance is posted, changed and removed with the account', async () => {
    const bank = await addBank('HDFC Current', { openingBalance: '25000' })
    expect(await trial({ id: bank.ledgerAccountId })).toBe('25000.00')
    expect(await trial({ key: 'opening_balance' })).toBe('-25000.00')

    await addBank('HDFC Main', {
      ledgerAccountId: bank.ledgerAccountId,
      openingBalance: '3000',
      overdrawn: true,
    })
    expect(await trial({ id: bank.ledgerAccountId })).toBe('-3000.00')
    expect(await trial({ key: 'opening_balance' })).toBe('3000.00')

    await caller.cashBank.removeBankAccount({
      companyId,
      ledgerAccountId: bank.ledgerAccountId,
    })
    expect(await trial({ id: bank.ledgerAccountId })).toBe('0.00')
    const accounts = await caller.cashBank.accounts({ companyId })
    expect(accounts.map((row) => row.name)).toEqual(['Cash', 'Bank'])
  })

  test('saving without changes posts nothing', async () => {
    const bank = await addBank('HDFC Current', { openingBalance: '100' })
    const before = await repositories.posting.listByCompanyId(companyId)
    const count = before.length
    await addBank('HDFC Current', {
      ledgerAccountId: bank.ledgerAccountId,
      openingBalance: '100.00',
      ifsc: 'hdfc0001234',
    })
    const after = await repositories.posting.listByCompanyId(companyId)
    expect(after).toHaveLength(count)
  })

  test('explains a wrong IFSC, account number, UPI ID or repeated name', async () => {
    await expect(addBank('A', { ifsc: 'HDFC123' })).rejects.toThrow('IFSC')
    await expect(addBank('A', { accountNumber: '12' })).rejects.toThrow(
      'Account number',
    )
    await expect(addBank('A', { upiId: 'shop' })).rejects.toThrow('UPI')
    await addBank('SBI')
    await expect(addBank('sbi')).rejects.toThrow('already used')
  })

  test('an account with a balance from transactions cannot be removed', async () => {
    const bank = await addBank('SBI')
    await caller.cashBank.adjust({
      companyId,
      accountId: bank.ledgerAccountId,
      direction: 'add',
      reason: 'owner_capital',
      amount: '700',
      entryDate: '2026-05-01',
    })
    await expect(
      caller.cashBank.removeBankAccount({
        companyId,
        ledgerAccountId: bank.ledgerAccountId,
      }),
    ).rejects.toThrow('700.00')
  })

  test('printing on invoices fills the company bank details', async () => {
    const bank = await addBank('SBI Current', {
      accountNumber: '123456789012',
      ifsc: 'SBIN0001234',
      upiId: 'noor@oksbi',
      printOnInvoice: true,
    })
    const company = () => companies.listByIds([companyId]).then(([row]) => row)
    expect(await company()).toMatchObject({
      bankName: 'SBI Current',
      bankAccountNumber: '123456789012',
      bankIfsc: 'SBIN0001234',
      upiId: 'noor@oksbi',
    })
    const accounts = await caller.cashBank.accounts({ companyId })
    expect(accounts.at(-1)?.printOnInvoice).toBe(true)

    await addBank('SBI Current', {
      ledgerAccountId: bank.ledgerAccountId,
      accountNumber: '123456789012',
      upiId: 'noor@oksbi',
      printOnInvoice: false,
    })
    expect(await company()).toMatchObject({ bankAccountNumber: '', upiId: '' })
  })

  test("another company's account cannot be read or used", async () => {
    const bank = await addBank('SBI')
    const otherCompanyId = crypto.randomUUID()
    await membershipRepository.create({
      id: crypto.randomUUID(),
      companyId: otherCompanyId,
      userId,
      role: 'owner',
      createdAt: new Date(),
    })
    await expect(
      caller.cashBank.transactions({
        companyId: otherCompanyId,
        ledgerAccountId: bank.ledgerAccountId,
      }),
    ).rejects.toThrow('Choose cash')
  })
})

describe('cash and transfers', () => {
  const adjust = (
    direction: 'add' | 'reduce',
    reason: string,
    amount: string,
  ) =>
    caller.cashBank.adjust({
      companyId,
      accountId: cashId,
      direction,
      reason,
      amount,
      entryDate: '2026-05-01',
    })

  test('adds and reduces cash against the ledger the reason names', async () => {
    await adjust('add', 'owner_capital', '1000')
    await adjust('reduce', 'owner_drawings', '300')
    await adjust('reduce', 'cash_difference', '50.50')
    expect(await trial({ id: cashId })).toBe('649.50')
    expect(await trial({ key: 'owner_capital' })).toBe('-1000.00')
    expect(await trial({ key: 'owner_drawings' })).toBe('300.00')
    expect(await trial({ key: 'cash_difference' })).toBe('50.50')
    await expect(adjust('add', 'sales', '10')).rejects.toThrow('reason')
    await expect(adjust('add', 'owner_drawings', '10')).rejects.toThrow(
      'reason',
    )
  })

  test('moves money cash to bank, bank to bank and back', async () => {
    const hdfc = await addBank('HDFC')
    const sbi = await addBank('SBI', { openingBalance: '900' })
    await adjust('add', 'owner_capital', '1000')
    const move = (from: string, to: string, amount: string) =>
      caller.cashBank.transfer({
        companyId,
        fromAccountId: from,
        toAccountId: to,
        amount,
        entryDate: '2026-05-02',
      })
    const first = await move(cashId, hdfc.ledgerAccountId, '600')
    await move(sbi.ledgerAccountId, hdfc.ledgerAccountId, '400')
    await move(hdfc.ledgerAccountId, cashId, '100')
    expect(first.entryNumber).toBe('TRF-0001')
    expect(await trial({ id: cashId })).toBe('500.00')
    expect(await trial({ id: hdfc.ledgerAccountId })).toBe('900.00')
    expect(await trial({ id: sbi.ledgerAccountId })).toBe('500.00')
    const row = (await rowsOf(hdfc.ledgerAccountId)).find(
      (entry) => entry.number === first.entryNumber,
    )
    expect(row).toMatchObject({
      type: 'Transfer',
      details: 'From Cash',
      moneyIn: '600.00',
    })
    await expect(move(cashId, cashId, '1')).rejects.toThrow('different')
    await expect(move(cashId, builtInBankId, '0')).rejects.toThrow(
      'greater than zero',
    )
  })

  test('cancelling reverses once and leaves the lists', async () => {
    const entry = await adjust('add', 'owner_capital', '1000')
    const cancelled = await caller.cashBank.cancelEntry({
      companyId,
      id: entry.id,
    })
    expect(cancelled.status).toBe('cancelled')
    expect(await trial({ id: cashId })).toBe('0.00')
    expect(await trial({ key: 'owner_capital' })).toBe('0.00')
    expect(await rowsOf(cashId)).toEqual([])
    await expect(
      caller.cashBank.cancelEntry({ companyId, id: entry.id }),
    ).rejects.toThrow('already cancelled')
  })

  test('a period starts from the balance brought forward', async () => {
    await adjust('add', 'owner_capital', '1000')
    const page = await caller.cashBank.transactions({
      companyId,
      ledgerAccountId: cashId,
      from: '2026-06-01',
    })
    expect(page).toMatchObject({
      broughtForward: '1000.00',
      balance: '1000.00',
      rows: [],
    })
  })
})

describe('cheques', () => {
  const cheque = (kind: 'receipt' | 'payment') =>
    caller.payments.post({
      companyId,
      kind,
      partyId: kind === 'receipt' ? customerId : supplierId,
      voucherDate: '2026-06-10',
      mode: 'cheque',
      reference: '004512',
      amount: '800.00',
      allocations: [],
    })
  const partyBalance = async (partyId: string) =>
    (
      await buildPartyStatement(
        {
          parties: repositories.parties,
          invoices: repositories.invoices,
          bills: repositories.bills,
          notes: repositories.creditDebitNotes,
          vouchers: repositories.paymentVouchers,
          openingBalances: repositories.openingBalances,
          postings: repositories.posting,
        },
        { companyId, partyId, from: '2026-04-01', to: '2027-03-31' },
      )
    ).closingBalance

  test('a received cheque settles the party, then reaches the bank on deposit', async () => {
    const bank = await addBank('HDFC')
    const receipt = await cheque('receipt')
    expect(receipt.cheque?.status).toBe('open')
    expect(await trial({ key: 'cheques_in_hand' })).toBe('800.00')
    expect(await trial({ key: 'customer_receivable' })).toBe('-800.00')
    const settled = await partyBalance(customerId)

    const cleared = await caller.payments.clearCheque({
      companyId,
      id: receipt.id,
      accountId: bank.ledgerAccountId,
      clearedDate: '2026-06-12',
    })
    expect(cleared.cheque).toMatchObject({
      status: 'cleared',
      clearedDate: '2026-06-12',
    })
    expect(await trial({ key: 'cheques_in_hand' })).toBe('0.00')
    expect(await trial({ id: bank.ledgerAccountId })).toBe('800.00')
    expect(await partyBalance(customerId)).toEqual(settled)
    expect(await rowsOf(bank.ledgerAccountId)).toMatchObject([
      { type: 'Cheque deposited', number: 'RCT-0001', date: '2026-06-12' },
    ])

    await expect(
      caller.payments.cancel({ companyId, id: receipt.id }),
    ).rejects.toThrow('Reopen it')
    await caller.payments.reopenCheque({ companyId, id: receipt.id })
    expect(await trial({ id: bank.ledgerAccountId })).toBe('0.00')
    expect(await trial({ key: 'cheques_in_hand' })).toBe('800.00')
    await caller.payments.cancel({ companyId, id: receipt.id })
    expect(await trial({ key: 'cheques_in_hand' })).toBe('0.00')
    expect(await trial({ key: 'customer_receivable' })).toBe('0.00')
  })

  test('an issued cheque is owed until it clears from the bank', async () => {
    const payment = await cheque('payment')
    expect(await trial({ key: 'cheques_issued' })).toBe('-800.00')
    expect(await trial({ key: 'supplier_payable' })).toBe('800.00')
    const clear = (clearedDate: string) =>
      caller.payments.clearCheque({
        companyId,
        id: payment.id,
        accountId: builtInBankId,
        clearedDate,
      })
    await expect(clear('2026-06-01')).rejects.toThrow('before')
    await clear('2026-06-15')
    expect(await trial({ key: 'cheques_issued' })).toBe('0.00')
    expect(await trial({ id: builtInBankId })).toBe('-800.00')
    await expect(clear('2026-06-15')).rejects.toThrow('not open')
  })

  test('other modes still need an account', async () => {
    await expect(
      caller.payments.post({
        companyId,
        kind: 'receipt',
        partyId: customerId,
        voucherDate: '2026-06-10',
        mode: 'upi',
        amount: '10.00',
        allocations: [],
      }),
    ).rejects.toThrow('cash or bank')
  })
})

describe('loans', () => {
  const loanInput = {
    name: 'Shop loan',
    lender: 'HDFC Bank',
    openingBalance: '100000',
    openingDate: '2026-05-01',
    interestRate: '12',
    termMonths: 12,
  }

  test('received, topped up, charged and repaid with interest', async () => {
    const bank = await addBank('HDFC')
    const accountId = bank.ledgerAccountId
    const loan = await caller.cashBank.createLoan({
      companyId,
      ...loanInput,
      receivedIntoAccountId: accountId,
      processingFee: '1500',
      feePaidFromAccountId: accountId,
    })
    const base = {
      companyId,
      loanId: loan.id,
      accountId,
      entryDate: '2026-06-01',
    }
    const repayment = await caller.cashBank.repayLoan({
      ...base,
      principal: '8000',
      interest: '1000',
    })
    const topUp = await caller.cashBank.addToLoan({ ...base, amount: '5000' })

    expect((await caller.cashBank.loans({ companyId }))[0]).toMatchObject({
      balance: '97000.00',
      principalPaid: '8000.00',
      interestPaid: '1000.00',
      charges: '1500.00',
    })
    expect(await trial({ id: accountId })).toBe('94500.00')
    expect(await trial({ key: 'loan_interest' })).toBe('1000.00')
    expect(await trial({ key: 'loan_charges' })).toBe('1500.00')

    await expect(
      caller.cashBank.repayLoan({ ...base, principal: '97000.01' }),
    ).rejects.toThrow('97000.00')
    await expect(
      caller.cashBank.repayLoan({ ...base, principal: '', interest: '' }),
    ).rejects.toThrow('principal or interest')

    await caller.cashBank.cancelEntry({ companyId, id: repayment.id })
    expect(await trial({ key: 'loan_interest' })).toBe('0.00')
    await caller.cashBank.repayLoan({ ...base, principal: '102000' })
    await expect(
      caller.cashBank.cancelEntry({ companyId, id: topUp.id }),
    ).rejects.toThrow('already repaid')

    await caller.cashBank.removeLoan({ companyId, loanId: loan.id })
    expect(await caller.cashBank.loans({ companyId })).toEqual([])
    expect(await trial({ id: accountId })).toBe('0.00')
    expect(await trial({ id: loan.ledgerAccountId })).toBe('0.00')
  })

  test('a journal posted straight to the loan shows on its statement', async () => {
    const loan = await caller.cashBank.createLoan({ companyId, ...loanInput })
    await postLedgerEntry(repositories.posting, {
      companyId,
      entryDate: '2026-07-01',
      narration: 'Interest added by the bank',
      voucherType: 'journal',
      lines: [
        { ledgerAccountId: cashId, debit: '250.00', credit: '0.00' },
        {
          ledgerAccountId: loan.ledgerAccountId,
          debit: '0.00',
          credit: '250.00',
        },
      ],
    })
    const rows = await caller.cashBank.loanStatement({
      companyId,
      loanId: loan.id,
    })
    expect(rows.at(-1)).toMatchObject({
      kind: 'journal',
      principal: '250.00',
      balance: '100250.00',
    })
  })

  test('a loan that was already running does not touch cash or bank', async () => {
    await caller.cashBank.createLoan({ companyId, ...loanInput })
    expect(await trial({ id: cashId })).toBe('0.00')
    expect(await trial({ key: 'opening_balance' })).toBe('100000.00')
  })
})

describe('expenses', () => {
  test('posts to a new category from a chosen bank, then cancels', async () => {
    const bank = await addBank('HDFC')
    const category = await caller.expenses.addCategory({
      companyId,
      name: 'Rent',
    })
    await expect(
      caller.expenses.addCategory({ companyId, name: 'rent ' }),
    ).rejects.toThrow('already used')
    const input = {
      companyId,
      expenseDate: '2026-06-01',
      narration: '',
      amount: '620.00',
      expenseAccountId: category.id,
      paymentAccountId: bank.ledgerAccountId,
      items: [
        { name: 'June', quantity: '2', rate: '300' },
        { name: 'Water', quantity: '', rate: '20' },
        { name: '', quantity: '', rate: '' },
      ],
    }
    const expense = await caller.expenses.post(input)
    expect(expense).toMatchObject({
      expenseNumber: 'EXP-0001',
      narration: 'Rent',
      items: [{ amount: '600.00' }, { amount: '20.00' }],
    })
    expect(await trial({ id: category.id })).toBe('620.00')
    expect(await rowsOf(bank.ledgerAccountId)).toMatchObject([
      { type: 'Expense', details: 'Rent', moneyOut: '620.00' },
    ])
    await expect(
      caller.expenses.post({ ...input, amount: '600' }),
    ).rejects.toThrow('total of the rows')

    await caller.expenses.cancel({ companyId, id: expense.id })
    expect(await trial({ id: category.id })).toBe('0.00')
    expect(await caller.expenses.list({ companyId })).toEqual([])
    expect(
      await caller.expenses.list({ companyId, includeCancelled: true }),
    ).toHaveLength(1)
    await expect(
      caller.expenses.cancel({ companyId, id: expense.id }),
    ).rejects.toThrow('already cancelled')
  })

  test('refuses a ledger that is not an expense or not cash or bank', async () => {
    const input = {
      companyId,
      expenseDate: '2026-06-01',
      narration: 'Tea',
      amount: '20',
      expenseAccountId: cashId,
      paymentAccountId: cashId,
    }
    await expect(caller.expenses.post(input)).rejects.toThrow('category')
  })
})

describe('other income', () => {
  const incomeInput = (categoryId: string, amount = '1500') => ({
    companyId,
    categoryId,
    accountId: cashId,
    amount,
    entryDate: '2026-05-01',
  })
  const balance = async (accountId: string) => {
    const report = await buildTrialBalance(
      { ledgers, postings: repositories.posting },
      companyId,
    )
    return report.rows.find((row) => row.accountId === accountId)?.balance
  }

  test('puts the money in the account and counts it as income', async () => {
    const rent = await caller.cashBank.addIncomeCategory({
      companyId,
      name: 'Rent received',
    })
    const entry = await caller.cashBank.addIncome(incomeInput(rent.id))

    expect(rent.accountType).toBe('income')
    expect(entry.entryNumber).toMatch(/^INC/)
    expect(await balance(cashId)).toBe('1500.00')
    expect(await balance(rent.id)).toBe('1500.00')
    expect(await caller.cashBank.income({ companyId })).toMatchObject([
      { id: entry.id, amount: '1500.00', status: 'posted' },
    ])
    const statement = await caller.cashBank.transactions({
      companyId,
      ledgerAccountId: cashId,
    })
    expect(statement.rows).toMatchObject([
      { type: 'Other income', details: 'Rent received' },
    ])
  })

  test('cancelling takes the money and the income back out', async () => {
    const rent = await caller.cashBank.addIncomeCategory({
      companyId,
      name: 'Rent received',
    })
    const entry = await caller.cashBank.addIncome(incomeInput(rent.id))
    await caller.cashBank.cancelEntry({ companyId, id: entry.id })

    expect((await balance(rent.id)) ?? '0.00').toBe('0.00')
    expect(await caller.cashBank.income({ companyId })).toMatchObject([
      { status: 'cancelled' },
    ])
  })

  test('refuses the sales ledger, a non-cash account and a zero amount', async () => {
    const accounts = await ledgers.listByCompanyId(companyId)
    const sales = accounts.find((row) => row.systemKey === 'sales')!
    const rent = await caller.cashBank.addIncomeCategory({
      companyId,
      name: 'Rent received',
    })
    await expect(
      caller.cashBank.addIncome(incomeInput(sales.id)),
    ).rejects.toThrow('Choose an income category')
    await expect(
      caller.cashBank.addIncome({
        ...incomeInput(rent.id),
        accountId: sales.id,
      }),
    ).rejects.toThrow()
    await expect(
      caller.cashBank.addIncome(incomeInput(rent.id, '0')),
    ).rejects.toThrow('greater than zero')
  })
})
