import { beforeEach, describe, expect, test } from 'vitest'

import { setupDefaultChartOfAccounts } from '#/features/accounting/chart-of-accounts.ts'
import { InMemoryLedgerAccountRepository } from '#/features/accounting/ledger-account-store.ts'
import { InMemoryLedgerPostingRepository } from '#/features/accounting/ledger-posting-store.ts'
import { createPostingTransaction } from '#/features/accounting/posting-transaction.ts'
import { InMemoryAuditLogRepository } from '#/features/audit/audit-store.ts'
import { createFinancialYear } from '#/features/companies/financial-year-service.ts'
import { InMemoryFinancialYearRepository } from '#/features/companies/financial-year-store.ts'
import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { InMemoryDashboardSummaryRepository } from '#/features/dashboard/dashboard-store.ts'
import { InMemoryDocumentSequenceRepository } from '#/features/documents/document-sequence-store.ts'
import { InMemoryExpenseRepository } from '#/features/expenses/expense-store.ts'
import { InMemoryEWayBillRepository } from '#/features/eway-bill/eway-bill-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InMemoryPartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-store.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import { InMemoryPaymentVoucherRepository } from '#/features/payments/payment-voucher-store.ts'
import { InMemoryPurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { InMemoryRecurringInvoiceRepository } from '#/features/sales/recurring-invoice-store.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { InMemorySalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'
import { createSalesRouter } from '#/features/sales/sales-router.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

import type { PostingRepositories } from '#/features/accounting/posting-transaction.ts'
import type { CompanyRecord } from '#/features/companies/company-service.ts'
import type { TRPCContext } from '#/integrations/trpc/init.ts'

const userId = crypto.randomUUID()
const companyId = crypto.randomUUID()

const context: TRPCContext = {
  session: {
    user: { id: userId, email: 'owner@example.com', name: 'Test Owner' },
    session: { id: crypto.randomUUID(), userId },
  },
  request: new Request('http://localhost/api/trpc'),
}

async function seed() {
  const eWayBills = new InMemoryEWayBillRepository()
  const audit = new InMemoryAuditLogRepository()
  const ledgers = new InMemoryLedgerAccountRepository()
  const repositories: PostingRepositories = {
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
    audit,
  }
  const financialYears = new InMemoryFinancialYearRepository()
  const year = await createFinancialYear(financialYears, {
    companyId,
    startDate: '2026-04-01',
    isActive: true,
  })
  const accounts = await setupDefaultChartOfAccounts(ledgers, {
    companyId,
    businessType: 'wholesale',
  })
  const byKey = (key: string) =>
    accounts.find((account) => account.systemKey === key)!.id

  const customer = await createParty(repositories.parties, {
    companyId,
    name: 'Test Customer',
    partyType: 'customer',
    gstin: '27AABCU9603R1ZM',
    billingAddress: 'Test street, Pune',
    stateCode: '27',
    creditLimit: null,
    paymentTermsDays: 30,
    receivableAccountId: byKey('customer_receivable'),
    payableAccountId: null,
  })
  const item = await createItem(repositories.items, {
    companyId,
    name: 'Monthly AMC',
    hsnCode: '9987',
    gstRate: '18.00',
    baseUnit: 'nos',
    purchaseRate: '0.00',
    saleRate: '1000.00',
    tracksInventory: false,
  })

  const company = {
    id: companyId,
    stateCode: '27',
    gstin: null,
    addressLine1: '',
    addressLine2: '',
    city: '',
    pincode: '',
  } as unknown as CompanyRecord

  const transaction = createPostingTransaction(repositories, () => null)
  const router = createTRPCRouter({
    sales: createSalesRouter(
      repositories.invoices,
      transaction,
      {
        companies: { listByIds: async () => [company] },
        parties: repositories.parties,
        items: repositories.items,
        getSecret: () => undefined,
        rateLimiter: { take: () => true },
      },
      eWayBills,
    ),
  })
  const caller = router.createCaller(context)

  const request = {
    companyId,
    companyStateCode: '27',
    companyGstin: null,
    customerId: customer.id,
    customerStateCode: '27',
    placeOfSupply: '27',
    financialYearId: year.id,
    series: 'INV',
    invoiceDate: '2026-07-05',
    dueDate: '2026-07-20',
    paymentMode: 'credit',
    narration: 'AMC July',
    salesAccountId: byKey('sales'),
    outputGstAccountId: byKey('output_gst'),
    receivableAccountId: byKey('customer_receivable'),
    cashAccountId: byKey('cash'),
    lines: [
      {
        itemId: item.id,
        description: 'Monthly AMC',
        quantity: '1',
        unit: 'nos',
        rate: '1000.00',
        gstRate: '18.00',
      },
    ],
  } satisfies Parameters<typeof caller.sales.postInvoice>[0]
  return { caller, request }
}

const owner = async () => {
  resetMembershipRepositoryForTests()
  await membershipRepository.create({
    id: crypto.randomUUID(),
    companyId,
    userId,
    role: 'owner',
    createdAt: new Date(),
  })
}

describe('invoice series', () => {
  beforeEach(owner)

  test('a new series starts at 1 and does not disturb the others', async () => {
    const { caller, request } = await seed()

    const first = await caller.sales.postInvoice({ ...request, series: 'exp' })
    const second = await caller.sales.postInvoice({ ...request, series: 'EXP' })
    const normal = await caller.sales.postInvoice(request)

    expect(first.invoiceNumber).toBe('EXP-0001')
    expect(second.invoiceNumber).toBe('EXP-0002')
    expect(normal.invoiceNumber).toBe('INV-0001')
  })

  test('refuses a series that cannot make a valid invoice number', async () => {
    const { caller, request } = await seed()

    await expect(
      caller.sales.postInvoice({ ...request, series: 'EX P' }),
    ).rejects.toThrow(/letters, digits/)
    await expect(
      caller.sales.postInvoice({ ...request, series: 'A'.repeat(12) }),
    ).rejects.toThrow(/at most 11/)
  })

  test('lists the standard series plus the ones already used', async () => {
    const { caller, request } = await seed()
    await caller.sales.postInvoice({ ...request, series: 'EXP' })

    const series = await caller.sales.listSeries({ companyId })

    expect(series).toEqual(['INV', 'TAX', 'RET', 'EXP'])
  })
})

describe('typing your own invoice number', () => {
  beforeEach(owner)

  test('uses the typed number and leaves the auto series untouched', async () => {
    const { caller, request } = await seed()

    const typed = await caller.sales.postInvoice({
      ...request,
      invoiceNumber: 'EXP/26-27/077',
    })
    const auto = await caller.sales.postInvoice(request)

    expect(typed.invoiceNumber).toBe('EXP/26-27/077')
    expect(auto.invoiceNumber).toBe('INV-0001')
  })

  test('refuses a number that breaks GST Rule 46', async () => {
    const { caller, request } = await seed()

    await expect(
      caller.sales.postInvoice({ ...request, invoiceNumber: 'INV 12 _x' }),
    ).rejects.toThrow(/letters, digits/)
    await expect(
      caller.sales.postInvoice({ ...request, invoiceNumber: 'A'.repeat(17) }),
    ).rejects.toThrow(/at most 16/)
  })

  test('refuses a number that is already used, with a plain message', async () => {
    const { caller, request } = await seed()
    await caller.sales.postInvoice({ ...request, invoiceNumber: 'EXP-5' })

    await expect(
      caller.sales.postInvoice({ ...request, invoiceNumber: 'EXP-5' }),
    ).rejects.toThrow('Invoice number EXP-5 is already used.')
  })

  test('auto numbering skips a number you already typed', async () => {
    const { caller, request } = await seed()
    await caller.sales.postInvoice({ ...request, invoiceNumber: 'INV-0001' })

    const auto = await caller.sales.postInvoice(request)

    expect(auto.invoiceNumber).toBe('INV-0002')
  })
})
