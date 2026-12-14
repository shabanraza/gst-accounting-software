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
import { createRecurringInvoicesRouter } from '#/features/sales/recurring-invoice-router.ts'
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

async function seed(today: string) {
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
    sales: createSalesRouter(repositories.invoices, transaction, {
      companies: { listByIds: async () => [company] },
      parties: repositories.parties,
      items: repositories.items,
      getSecret: () => undefined,
      rateLimiter: { take: () => true },
    }),
    recurringInvoices: createRecurringInvoicesRouter({
      transaction,
      recurring: repositories.recurringInvoices,
      companies: { listByIds: async () => [company] },
      ledgers,
      financialYears,
      today: () => today,
    }),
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
  const invoice = await caller.sales.postInvoice(request)

  return { caller, audit, repositories, invoice, request }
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

/** Posts a changed copy of the seeded invoice in its place. */
async function seedAndReissue(
  before: (seeded: Awaited<ReturnType<typeof seed>>) => Promise<unknown> = async () => {},
) {
  const seeded = await seed('2026-08-05')
  await before(seeded)
  const { invoice } = seeded
  const reissue = () =>
    seeded.caller.sales.postInvoice({
      ...seeded.request,
      replacesInvoiceId: invoice.id,
      lines: [{ ...seeded.request.lines[0], quantity: '2' }],
    })
  return { ...seeded, reissue }
}

async function statuses(repositories: PostingRepositories) {
  const invoices = await repositories.invoices.listByCompanyId(companyId)
  return invoices
    .map((entry) => `${entry.invoiceNumber} ${entry.status}`)
    .sort()
}

describe('editing a sales invoice', () => {
  beforeEach(owner)

  test('cancels the old invoice and posts the changed one under a new number', async () => {
    const { reissue, repositories, audit } = await seedAndReissue()

    const next = await reissue()

    expect(next).toMatchObject({
      invoiceNumber: 'INV-0002',
      totalAmount: '2000.00',
    })
    expect(await statuses(repositories)).toEqual([
      'INV-0001 cancelled',
      'INV-0002 posted',
    ])
    // Sale, its reversal, and the new sale.
    expect(await repositories.posting.listByCompanyId(companyId)).toHaveLength(3)
    const actions = (await audit.listByCompanyId(companyId)).map(
      (event) => event.action,
    )
    expect(actions).toContain('sales_invoice.cancelled')
  })

  test('is refused once money has been received against it', async () => {
    const { reissue, repositories } = await seedAndReissue(
      async ({ repositories: repos, invoice }) =>
        repos.invoices.save({
          ...invoice,
          outstandingAmount: '100.00',
          paymentStatus: 'Part paid',
        }),
    )

    await expect(reissue()).rejects.toThrow(
      'This invoice has a payment or return against it, so it cannot be edited.',
    )
    expect(await statuses(repositories)).toEqual(['INV-0001 posted'])
  })

  test('is refused once goods have been returned against it', async () => {
    const { reissue, repositories } = await seedAndReissue(
      async ({ repositories: repos, invoice }) =>
        repos.creditDebitNotes.create({
          id: crypto.randomUUID(),
          companyId,
          noteType: 'credit',
          noteNumber: 'CN-0001',
          noteDate: '2026-07-06',
          partyId: invoice.customerId,
          referenceDocumentId: invoice.id,
          taxableAmount: '100.00',
          totalGstAmount: '18.00',
          totalAmount: '118.00',
          ledgerEntryId: crypto.randomUUID(),
          narration: '',
          createdAt: new Date(),
        }),
    )

    await expect(reissue()).rejects.toThrow('cannot be edited')
    expect(await statuses(repositories)).toEqual(['INV-0001 posted'])
  })
})
