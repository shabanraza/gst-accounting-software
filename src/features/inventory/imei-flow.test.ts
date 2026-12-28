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
import { InMemoryGodownRepository } from '#/features/inventory/godown-store.ts'
import { createInventoryRouter } from '#/features/inventory/inventory-router.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { InMemoryItemUnitRepository } from '#/features/inventory/item-unit-store.ts'
import { InMemoryPriceListRepository } from '#/features/inventory/price-list-store.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InMemoryPartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-store.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import { InMemoryPaymentVoucherRepository } from '#/features/payments/payment-voucher-store.ts'
import { InMemoryPurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { createPurchasesRouter } from '#/features/purchases/purchase-router.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { createReturnsRouter } from '#/features/returns/returns-router.ts'
import { InMemoryRecurringInvoiceRepository } from '#/features/sales/recurring-invoice-store.ts'
import { InMemorySalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'
import { createSalesRouter } from '#/features/sales/sales-router.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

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

const A = '490154203237518'
const B = '356938035643809'
const C = '352099001761481'

async function seed() {
  const ledgers = new InMemoryLedgerAccountRepository()
  const units = new InMemoryItemUnitRepository()
  const repositories = {
    invoices: new InMemorySalesInvoiceRepository(),
    bills: new InMemoryPurchaseBillRepository(),
    posting: new InMemoryLedgerPostingRepository(),
    stock: new InMemoryStockStore(),
    items: new InMemoryItemRepository(),
    units,
    parties: new InMemoryPartyRepository(),
    dashboard: new InMemoryDashboardSummaryRepository(),
    sequences: new InMemoryDocumentSequenceRepository(),
    paymentVouchers: new InMemoryPaymentVoucherRepository(),
    openingBalances: new InMemoryPartyOpeningBalanceRepository(),
    expenses: new InMemoryExpenseRepository(),
    recurringInvoices: new InMemoryRecurringInvoiceRepository(),
    creditDebitNotes: new InMemoryCreditDebitNoteRepository(),
    audit: new InMemoryAuditLogRepository(),
  }
  const financialYears = new InMemoryFinancialYearRepository()
  await createFinancialYear(financialYears, {
    companyId,
    startDate: '2026-04-01',
  })
  const accounts = await setupDefaultChartOfAccounts(ledgers, {
    companyId,
    businessType: 'retail',
  })
  const account = (key: string) =>
    accounts.find((entry) => entry.systemKey === key)!.id
  const party = (partyType: 'customer' | 'supplier') =>
    createParty(repositories.parties, {
      companyId,
      name: `Test ${partyType}`,
      partyType,
      gstin: null,
      billingAddress: 'Test street, Pune',
      stateCode: '27',
      creditLimit: null,
      paymentTermsDays: 0,
      receivableAccountId:
        partyType === 'customer' ? account('customer_receivable') : null,
      payableAccountId:
        partyType === 'supplier' ? account('supplier_payable') : null,
    })
  const customer = await party('customer')
  const supplier = await party('supplier')

  const transaction = createPostingTransaction(repositories, () => null)
  const router = createTRPCRouter({
    sales: createSalesRouter(repositories.invoices, transaction, {
      companies: { listByIds: async () => [] },
      parties: repositories.parties,
      items: repositories.items,
      getSecret: () => undefined,
      rateLimiter: { take: () => true },
    }),
    purchases: createPurchasesRouter(repositories.bills, transaction, ledgers),
    returns: createReturnsRouter({
      transaction,
      notes: repositories.creditDebitNotes,
      financialYears,
      ledgers,
      bills: repositories.bills,
    }),
    inventory: createInventoryRouter(
      repositories.items,
      repositories.stock,
      new InMemoryGodownRepository(),
      new InMemoryPriceListRepository(),
      ledgers,
      transaction,
      financialYears,
      repositories.audit,
      repositories.recurringInvoices,
      { units, invoices: repositories.invoices, bills: repositories.bills },
    ),
  })
  const api = router.createCaller(context)

  const details = {
    companyId,
    name: 'Test Phone',
    hsnCode: '8517',
    gstRate: '18.00',
    baseUnit: 'Nos',
    purchaseRate: '8000.00',
    saleRate: '9000.00',
    tracksInventory: true,
    tracksImei: true,
  }
  const { item } = await api.inventory.createItemWithOpening(details)
  const line = (rate: string, imeis: Array<{ imei1: string; imei2?: string }>) => ({
    itemId: item.id,
    description: item.name,
    quantity: String(imeis.length),
    unit: 'Nos',
    rate,
    gstRate: '18.00',
    imeis,
  })
  const buy = (imeis: Array<{ imei1: string; imei2?: string }>) =>
    api.purchases.postBill({
      companyId,
      companyStateCode: '27',
      financialYearStart: '2026-04-01',
      supplierId: supplier.id,
      supplierBillNumber: 'B-1',
      billDate: '2026-04-02',
      dueDate: '2026-04-02',
      purchaseAccountId: account('purchase'),
      inputGstAccountId: account('input_gst'),
      payableAccountId: account('supplier_payable'),
      stockAccountId: account('stock_in_hand'),
      lines: [line('8000', imeis)],
    })
  const sell = (imeis: Array<{ imei1: string }>, replacesInvoiceId?: string) =>
    api.sales.postInvoice({
      companyId,
      companyStateCode: '27',
      customerId: customer.id,
      customerStateCode: '27',
      invoiceNumber: replacesInvoiceId ? 'INV-2' : 'INV-1',
      replacesInvoiceId,
      invoiceDate: '2026-04-03',
      paymentMode: 'credit',
      salesAccountId: account('sales'),
      outputGstAccountId: account('output_gst'),
      receivableAccountId: account('customer_receivable'),
      cashAccountId: account('cash'),
      lines: [line('9000', imeis)],
    })
  const statuses = async () =>
    Object.fromEntries(
      (await api.inventory.listHandsets({ companyId })).map((unit) => [
        unit.imei1,
        unit.status,
      ]),
    )
  return { api, item, details, buy, sell, statuses, line, customer, supplier, account }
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

describe('IMEI through the books', () => {
  test('buying registers handsets and selling one shows on the invoice', async () => {
    const { api, buy, sell, statuses } = await seed()
    await buy([{ imei1: A, imei2: B }, { imei1: C }])

    const invoice = await sell([{ imei1: B }])

    expect(invoice.lines[0].imeis).toEqual([{ imei1: A, imei2: B }])
    expect(await statuses()).toEqual({ [A]: 'sold', [C]: 'in_stock' })
    expect(
      await api.inventory.findHandset({ companyId, imei: B }),
    ).toMatchObject({
      itemName: 'Test Phone',
      invoiceNumber: 'INV-1',
      billNumber: 'B-1',
    })
  })

  test('cancelling frees the handset, and editing can sell it again', async () => {
    const { api, buy, sell, statuses } = await seed()
    await buy([{ imei1: A }, { imei1: C }])
    const first = await sell([{ imei1: A }])

    const second = await sell([{ imei1: A }], first.id)
    expect(await statuses()).toEqual({ [A]: 'sold', [C]: 'in_stock' })

    await api.sales.cancelInvoice({ companyId, id: second.id })
    expect(await statuses()).toEqual({ [A]: 'in_stock', [C]: 'in_stock' })
  })

  test('a sales return puts the handset back; a purchase return removes it', async () => {
    const { api, buy, sell, statuses, line, customer, supplier, account } =
      await seed()
    const bill = await buy([{ imei1: A }, { imei1: C }])
    const invoice = await sell([{ imei1: A }])

    await api.returns.postSalesReturn({
      companyId,
      companyStateCode: '27',
      customerId: customer.id,
      customerStateCode: '27',
      salesInvoiceId: invoice.id,
      returnDate: '2026-04-04',
      salesAccountId: account('sales'),
      outputGstAccountId: account('output_gst'),
      receivableAccountId: account('customer_receivable'),
      lines: [line('9000', [{ imei1: A }])],
    })
    await api.returns.postPurchaseReturn({
      companyId,
      companyStateCode: '27',
      supplierId: supplier.id,
      supplierStateCode: '27',
      purchaseBillId: bill.id,
      returnDate: '2026-04-05',
      purchaseAccountId: account('purchase'),
      inputGstAccountId: account('input_gst'),
      payableAccountId: account('supplier_payable'),
      lines: [line('8000', [{ imei1: C }])],
    })

    expect(await statuses()).toEqual({ [A]: 'in_stock', [C]: 'returned' })
  })

  test('a tracked line without its numbers is refused', async () => {
    const { buy, sell } = await seed()
    await buy([{ imei1: A }])

    await expect(sell([])).rejects.toThrow()
    await expect(sell([{ imei1: C }])).rejects.toThrow('not in stock')
  })

  test('tracking cannot be switched while the item has stock', async () => {
    const { api, item, details, buy } = await seed()
    await buy([{ imei1: A }])

    await expect(
      api.inventory.updateItem({ ...details, itemId: item.id, tracksImei: false }),
    ).rejects.toThrow('only while this item has no stock')
  })

  test('opening stock registers its handsets', async () => {
    const { api, details, statuses } = await seed()

    await api.inventory.createItemWithOpening({
      ...details,
      name: 'Old Phone',
      openingQuantity: '1',
      openingImeis: [{ imei1: C }],
    })

    expect(await statuses()).toEqual({ [C]: 'in_stock' })
  })
})
