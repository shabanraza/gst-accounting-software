import Decimal from 'decimal.js'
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
import { InMemoryVoucherDraftRepository } from '#/features/drafts/voucher-draft-store.ts'
import { InMemoryExpenseRepository } from '#/features/expenses/expense-store.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import { InMemoryPartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-store.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import { InMemoryPaymentVoucherRepository } from '#/features/payments/payment-voucher-store.ts'
import { InMemoryPurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { createPurchasesRouter } from '#/features/purchases/purchase-router.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { postPurchaseReturn } from '#/features/returns/purchase-return-service.ts'
import { postSalesReturn } from '#/features/returns/sales-return-service.ts'
import { InMemoryRecurringInvoiceRepository } from '#/features/sales/recurring-invoice-store.ts'
import { InMemorySalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'
import { InMemoryReportRepository } from '#/features/reports/report-sources.ts'
import { createSalesRouter } from '#/features/sales/sales-router.ts'
import { InMemoryCompanySettingsRepository } from '#/features/settings/company-settings-store.ts'
import { defaultCompanySettings } from '#/features/settings/company-settings.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

const userId = crypto.randomUUID()
const companyId = crypto.randomUUID()

async function seed({ enabled = true } = {}) {
  const ledgers = new InMemoryLedgerAccountRepository()
  const financialYears = new InMemoryFinancialYearRepository()
  const settings = new InMemoryCompanySettingsRepository()
  await settings.save(companyId, {
    ...defaultCompanySettings,
    useTdsTcs: enabled,
  })
  const notes = new InMemoryCreditDebitNoteRepository()
  const repositories = {
    invoices: new InMemorySalesInvoiceRepository(notes),
    bills: new InMemoryPurchaseBillRepository(notes),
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
    creditDebitNotes: notes,
    audit: new InMemoryAuditLogRepository(),
    drafts: new InMemoryVoucherDraftRepository(),
    settings,
    ledgers,
  }
  const year = await createFinancialYear(financialYears, {
    companyId,
    startDate: '2026-04-01',
    isActive: true,
  })
  const accounts = await setupDefaultChartOfAccounts(ledgers, {
    companyId,
    businessType: 'wholesale',
  })
  const key = (systemKey: string) =>
    accounts.find((account) => account.systemKey === systemKey)!.id
  const party = (name: string, partyType: 'customer' | 'supplier') =>
    createParty(repositories.parties, {
      companyId,
      name,
      partyType,
      gstin: null,
      stateCode: '27',
      creditLimit: null,
      paymentTermsDays: 0,
      receivableAccountId:
        partyType === 'customer' ? key('customer_receivable') : null,
      payableAccountId:
        partyType === 'supplier' ? key('supplier_payable') : null,
    })
  const customer = await party('Ravi', 'customer')
  const supplier = await party('Noor', 'supplier')
  const item = await createItem(repositories.items, {
    companyId,
    name: 'Cloth',
    hsnCode: '5208',
    gstRate: '18.00',
    baseUnit: 'mtr',
    purchaseRate: '100.00',
    saleRate: '200.00',
    tracksInventory: false,
  })
  const transaction = createPostingTransaction(repositories, () => null)
  const router = createTRPCRouter({
    sales: createSalesRouter(
      repositories.invoices,
      transaction,
      {
        companies: { listByIds: async () => [] },
        parties: repositories.parties,
        items: repositories.items,
        getSecret: () => undefined,
        rateLimiter: { take: () => true },
      },
      undefined,
      { ledgers, financialYears },
    ),
    purchases: createPurchasesRouter(
      repositories.bills,
      transaction,
      ledgers,
      undefined,
      undefined,
      financialYears,
    ),
  })
  const caller = router.createCaller({
    session: {
      user: { id: userId, email: 'owner@example.com', name: 'Owner' },
      session: { id: crypto.randomUUID(), userId },
    },
    request: new Request('http://localhost/api/trpc'),
  })
  const line = {
    itemId: item.id,
    description: 'Cloth',
    quantity: '10',
    unit: 'mtr',
    rate: '100.00',
    gstRate: '18.00',
  }
  const sell = (
    extra: Partial<Parameters<typeof caller.sales.postInvoice>[0]> = {},
  ) =>
    caller.sales.postInvoice({
      companyId,
      companyStateCode: '27',
      companyGstin: '27AABCU9603R1ZM',
      companyAddressLine1: 'MG Road',
      customerId: customer.id,
      customerStateCode: '27',
      financialYearId: year.id,
      series: 'INV',
      invoiceDate: '2026-07-05',
      paymentMode: 'credit',
      salesAccountId: key('sales'),
      outputGstAccountId: key('output_gst'),
      receivableAccountId: key('customer_receivable'),
      cashAccountId: key('cash'),
      lines: [line],
      ...extra,
    })
  const buy = (
    extra: Partial<Parameters<typeof caller.purchases.postBill>[0]> = {},
  ) =>
    caller.purchases.postBill({
      companyId,
      companyStateCode: '27',
      financialYearStart: '2026-04-01',
      supplierId: supplier.id,
      supplierBillNumber: 'S-1',
      billDate: '2026-07-05',
      purchaseAccountId: key('purchase'),
      inputGstAccountId: key('input_gst'),
      payableAccountId: key('supplier_payable'),
      stockAccountId: key('stock_in_hand'),
      lines: [line],
      ...extra,
    })
  /** Debit minus credit on the ledger with this system key. */
  const balance = async (systemKey: string) => {
    const account = (await ledgers.listByCompanyId(companyId)).find(
      (entry) => entry.systemKey === systemKey,
    )
    return (await repositories.posting.listByCompanyId(companyId))
      .flatMap((entry) => entry.lines)
      .filter((row) => row.ledgerAccountId === account?.id)
      .reduce(
        (sum, row) => sum.plus(row.debit).minus(row.credit),
        new Decimal(0),
      )
      .toFixed(2)
  }
  const dependencies = {
    ...repositories,
    notes,
    financialYears,
  }
  return {
    ...repositories,
    caller,
    customer,
    supplier,
    item,
    sell,
    buy,
    balance,
    key,
    dependencies,
  }
}

beforeEach(async () => {
  resetMembershipRepositoryForTests()
  await membershipRepository.create({
    id: crypto.randomUUID(),
    companyId,
    userId,
    role: 'owner',
    createdAt: new Date(),
  })
})

describe('TCS on a sale', () => {
  test('adds to the amount receivable and posts to its own ledger', async () => {
    const world = await seed()
    const invoice = await world.sell({ tcsRate: '1' })

    expect(invoice).toMatchObject({
      taxableAmount: '1000.00',
      totalGstAmount: '180.00',
      tcsRate: '1',
      tcsAmount: '11.80',
      totalAmount: '1191.80',
      outstandingAmount: '1191.80',
    })
    expect(await world.balance('customer_receivable')).toBe('1191.80')
    expect(await world.balance('sales')).toBe('-1000.00')
    expect(await world.balance('output_gst')).toBe('-180.00')
    expect(await world.balance('tcs_payable')).toBe('-11.80')
  })

  test('money taken with the bill covers the tax too', async () => {
    const world = await seed()
    const invoice = await world.sell({
      tcsRate: '1',
      payments: [{ mode: 'upi', amount: '1191.80' }],
    })
    expect(invoice).toMatchObject({
      paymentStatus: 'Paid',
      outstandingAmount: '0.00',
    })
    expect(await world.balance('customer_receivable')).toBe('0.00')
  })

  test('cancelling reverses it', async () => {
    const world = await seed()
    const invoice = await world.sell({ tcsRate: '1' })
    await world.caller.sales.cancelInvoice({ companyId, id: invoice.id })
    for (const key of ['customer_receivable', 'sales', 'tcs_payable']) {
      expect(await world.balance(key)).toBe('0.00')
    }
  })

  test('editing keeps the rate unless it is cleared', async () => {
    const world = await seed()
    const first = await world.sell({ tcsRate: '1' })
    const kept = await world.sell({ replacesInvoiceId: first.id })
    expect(kept.tcsAmount).toBe('11.80')
    expect(await world.balance('tcs_payable')).toBe('-11.80')

    const cleared = await world.sell({
      replacesInvoiceId: kept.id,
      tcsRate: '',
    })
    expect(cleared.totalAmount).toBe('1180.00')
    expect(await world.balance('tcs_payable')).toBe('0.00')
  })

  test('is refused while the setting is off', async () => {
    const world = await seed({ enabled: false })
    await expect(world.sell({ tcsRate: '1' })).rejects.toThrow(
      'Turn on TDS and TCS',
    )
    expect(await world.posting.listByCompanyId(companyId)).toHaveLength(0)
  })

  test('a return against it is refused', async () => {
    const world = await seed()
    const invoice = await world.sell({ tcsRate: '1' })
    await expect(
      postSalesReturn(world.dependencies, {
        companyId,
        companyStateCode: '27',
        customerId: world.customer.id,
        customerStateCode: '27',
        salesInvoiceId: invoice.id,
        returnDate: '2026-07-06',
        salesAccountId: world.key('sales'),
        outputGstAccountId: world.key('output_gst'),
        receivableAccountId: world.key('customer_receivable'),
        lines: [
          {
            itemId: world.item.id,
            description: 'Cloth',
            quantity: '1',
            unit: 'mtr',
            rate: '100.00',
            gstRate: '18.00',
          },
        ],
      }),
    ).rejects.toThrow('TCS')
  })
})

describe('TDS on a purchase', () => {
  test('reduces what the supplier is owed and posts to its own ledger', async () => {
    const world = await seed()
    const bill = await world.buy({ tdsRate: '2' })

    // 2% of the value before GST.
    expect(bill).toMatchObject({
      taxableAmount: '1000.00',
      totalGstAmount: '180.00',
      tdsRate: '2',
      tdsAmount: '20.00',
      totalAmount: '1160.00',
      outstandingAmount: '1160.00',
    })
    expect(await world.balance('supplier_payable')).toBe('-1160.00')
    expect(await world.balance('purchase')).toBe('1000.00')
    expect(await world.balance('input_gst')).toBe('180.00')
    expect(await world.balance('tds_payable')).toBe('-20.00')
  })

  test('the payment made with the bill is of the net amount', async () => {
    const world = await seed()
    const bill = await world.buy({
      tdsRate: '2',
      payments: [{ mode: 'cash', amount: '1160.00' }],
    })
    expect(bill).toMatchObject({
      paymentStatus: 'Paid',
      outstandingAmount: '0.00',
    })
    expect(await world.balance('supplier_payable')).toBe('0.00')
  })

  test('editing keeps the rate and cancelling reverses everything', async () => {
    const world = await seed()
    const first = await world.buy({ tdsRate: '2' })
    const edited = await world.buy({ replacesBillId: first.id })
    expect(edited.tdsAmount).toBe('20.00')
    expect(await world.balance('tds_payable')).toBe('-20.00')

    await world.caller.purchases.cancelBill({ companyId, id: edited.id })
    for (const key of ['supplier_payable', 'purchase', 'tds_payable']) {
      expect(await world.balance(key)).toBe('0.00')
    }
  })

  test('a return against it is refused', async () => {
    const world = await seed()
    const bill = await world.buy({ tdsRate: '2' })
    await expect(
      postPurchaseReturn(world.dependencies, {
        companyId,
        companyStateCode: '27',
        supplierId: world.supplier.id,
        supplierStateCode: '27',
        purchaseBillId: bill.id,
        returnDate: '2026-07-06',
        purchaseAccountId: world.key('purchase'),
        inputGstAccountId: world.key('input_gst'),
        payableAccountId: world.key('supplier_payable'),
        lines: [],
      }),
    ).rejects.toThrow('TDS')
  })
})

describe('salesperson on a sale', () => {
  test('is kept through an edit and listed once', async () => {
    const world = await seed()
    const first = await world.sell({ salesperson: '  Asha   Khan ' })
    expect(first.salesperson).toBe('Asha Khan')
    const edited = await world.sell({ replacesInvoiceId: first.id })
    expect(edited.salesperson).toBe('Asha Khan')
    await world.sell({ salesperson: 'Asha Khan' })
    await world.sell({ salesperson: 'Bilal' })
    await world.sell()
    expect(await world.caller.sales.listSalespersons({ companyId })).toEqual([
      'Asha Khan',
      'Bilal',
    ])
  })
})

describe('saving a draft', () => {
  test('finishing it removes it, and it cannot be posted twice', async () => {
    const world = await seed()
    const draftId = crypto.randomUUID()
    await world.drafts.save({
      id: draftId,
      companyId,
      kind: 'sales',
      partyName: 'Ravi',
      totalAmount: '1180.00',
      form: { lines: [] },
      createdAt: new Date(),
      updatedAt: new Date(),
    })
    await world.sell({ draftId })
    expect(await world.drafts.list(companyId, 'sales')).toEqual([])
    await expect(world.sell({ draftId })).rejects.toThrow('draft')
    expect(await world.invoices.listByCompanyId(companyId)).toHaveLength(1)
  })
})

describe('reports', () => {
  test('keep TCS and TDS out of sale and purchase value', async () => {
    const world = await seed()
    await world.sell({ tcsRate: '1', salesperson: 'Asha' })
    await world.sell()
    await world.buy({ tdsRate: '2' })
    const reports = new InMemoryReportRepository({
      ...world.dependencies,
      vouchers: world.paymentVouchers,
      postings: world.posting,
      cashBank: { listEntries: async () => [] },
      salesDocuments: { listByCompanyId: async () => [] },
      purchaseOrders: { listByCompanyId: async () => [] },
    })

    const bySalesperson = await reports.run({
      companyId,
      report: 'sales-by-salesperson',
    })
    expect(bySalesperson.rows).toMatchObject([
      { salesperson: 'Asha', bills: '1', net: '1000.00', total: '1191.80' },
      { salesperson: 'No salesperson', bills: '1', total: '1180.00' },
    ])
    const purchases = await reports.run({
      companyId,
      report: 'purchase-register',
    })
    expect(purchases.rows[0]).toMatchObject({
      net: '1000.00',
      gst: '180.00',
      total: '1180.00',
      balance: '1160.00',
    })
    const hsn = await reports.run({ companyId, report: 'hsn-summary' })
    expect(hsn.totals).toMatchObject({ net: '2000.00' })
  })
})
