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
  const line = (
    rate: string,
    imeis: Array<{ imei1: string; imei2?: string }>,
  ) => ({
    itemId: item.id,
    description: item.name,
    quantity: String(imeis.length),
    unit: 'Nos',
    rate,
    gstRate: '18.00',
    imeis,
  })
  const buy = (
    imeis: Array<{ imei1: string; imei2?: string }>,
    quantity = String(imeis.length),
  ) =>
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
      lines: [{ ...line('8000', imeis), quantity }],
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
  return {
    api,
    item,
    details,
    buy,
    sell,
    statuses,
    line,
    customer,
    supplier,
    account,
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

  test('past prices skip cancelled invoices and other companies', async () => {
    const { api, item, buy, sell, customer, supplier } = await seed()
    await buy([{ imei1: A }, { imei1: C }])
    const cancelled = await sell([{ imei1: A }])
    await sell([{ imei1: A }], cancelled.id)
    const query = { companyId, itemId: item.id }

    const sales = await api.sales.itemPrices({
      ...query,
      partyId: customer.id,
    })
    expect(sales.party.map((price) => price.number)).toEqual(['INV-2'])
    expect(sales.others).toEqual([])

    const purchases = await api.purchases.itemPrices(query)
    expect(purchases.others).toMatchObject([
      { number: 'B-1', partyId: supplier.id, partyName: 'Test supplier' },
    ])
    await expect(
      api.sales.itemPrices({ ...query, companyId: crypto.randomUUID() }),
    ).rejects.toThrow()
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

  test('a purchase can leave numbers out and add them later', async () => {
    const { api, item, buy, sell, statuses, line, supplier, account } =
      await seed()
    const bill = await buy([{ imei1: A }], '3')
    expect(await statuses()).toEqual({ [A]: 'in_stock' })
    const gaps = () => api.inventory.handsetGaps({ companyId, itemId: item.id })
    const [gap] = await gaps()
    expect(gap.missing).toBe(2)

    // One of the two is numbered now, the other stays for later.
    await api.inventory.numberStock({
      companyId,
      itemId: item.id,
      godowns: [{ godownName: gap.godownName, imeis: [{ imei1: C }] }],
    })
    expect((await gaps())[0].missing).toBe(1)
    await sell([{ imei1: A }])

    // Numbered later, it can still go back on the bill it came from.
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
    expect(await statuses()).toEqual({ [A]: 'sold', [C]: 'returned' })
  })

  test('a purchase needs no numbers at all, but never more than it buys', async () => {
    const { buy, statuses } = await seed()
    await expect(buy([{ imei1: A }, { imei1: C }], '1')).rejects.toThrow(
      'more IMEI numbers than handsets',
    )
    await buy([], '2')
    expect(await statuses()).toEqual({})
  })

  test('tracking cannot be switched while the item has stock', async () => {
    const { api, item, details, buy } = await seed()
    await buy([{ imei1: A }])

    await expect(
      api.inventory.updateItem({
        ...details,
        itemId: item.id,
        tracksImei: false,
      }),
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

describe('stock that was there before IMEI tracking', () => {
  async function untrackedStock() {
    const world = await seed()
    const { item } = await world.api.inventory.createItemWithOpening({
      ...world.details,
      name: 'Old Phone',
      tracksImei: false,
      openingQuantity: '2',
    })
    const gaps = () =>
      world.api.inventory.handsetGaps({ companyId, itemId: item.id })
    const number = (godownName: string, imeis: Array<{ imei1: string }>) =>
      world.api.inventory.numberStock({
        companyId,
        itemId: item.id,
        godowns: [{ godownName, imeis }],
      })
    return { ...world, old: item, gaps, number }
  }

  test('numbering the stock on hand turns tracking on without moving stock', async () => {
    const { api, old, gaps, number, statuses } = await untrackedStock()
    const [gap] = await gaps()
    expect(gap.missing).toBe(2)

    await number(gap.godownName, [{ imei1: A }, { imei1: C }])

    expect(await statuses()).toEqual({ [A]: 'in_stock', [C]: 'in_stock' })
    expect(await gaps()).toEqual([])
    const items = await api.inventory.listItems({ companyId })
    expect(items.find((entry) => entry.id === old.id)?.tracksImei).toBe(true)
    expect(
      await api.inventory.getCurrentStock({ companyId, itemId: old.id }),
    ).toBe('2')
  })

  test('every handset on hand must be numbered, and no more', async () => {
    const { gaps, number, statuses } = await untrackedStock()
    const [gap] = await gaps()

    await expect(number(gap.godownName, [{ imei1: A }])).rejects.toThrow(
      'all 2 handsets',
    )
    await expect(number('Nowhere', [{ imei1: A }])).rejects.toThrow()
    expect(await statuses()).toEqual({})
  })

  test('a purchase bill from before tracking can still be returned', async () => {
    const { api, supplier, account, details, statuses } = await seed()
    const { item } = await api.inventory.createItemWithOpening({
      ...details,
      name: 'Old Phone',
      tracksImei: false,
    })
    const oldLine = {
      itemId: item.id,
      description: item.name,
      quantity: '1',
      unit: 'Nos',
      rate: '8000',
      gstRate: '18.00',
    }
    const bill = await api.purchases.postBill({
      companyId,
      companyStateCode: '27',
      financialYearStart: '2026-04-01',
      supplierId: supplier.id,
      supplierBillNumber: 'OLD-1',
      billDate: '2026-04-02',
      dueDate: '2026-04-02',
      purchaseAccountId: account('purchase'),
      inputGstAccountId: account('input_gst'),
      payableAccountId: account('supplier_payable'),
      stockAccountId: account('stock_in_hand'),
      lines: [oldLine],
    })
    const [gap] = await api.inventory.handsetGaps({
      companyId,
      itemId: item.id,
    })
    await api.inventory.numberStock({
      companyId,
      itemId: item.id,
      godowns: [{ godownName: gap.godownName, imeis: [{ imei1: A }] }],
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
      lines: [{ ...oldLine, imeis: [{ imei1: A }] }],
    })

    expect(await statuses()).toEqual({ [A]: 'returned' })
  })

  test('a sale from before tracking can be returned, then numbered', async () => {
    const { api, customer, account, old, gaps } = await untrackedStock()
    const oldLine = {
      itemId: old.id,
      description: old.name,
      quantity: '1',
      unit: 'Nos',
      rate: '9000',
      gstRate: '18.00',
    }
    const invoice = await api.sales.postInvoice({
      companyId,
      companyStateCode: '27',
      customerId: customer.id,
      customerStateCode: '27',
      invoiceNumber: 'OLD-INV',
      invoiceDate: '2026-04-03',
      paymentMode: 'credit',
      salesAccountId: account('sales'),
      outputGstAccountId: account('output_gst'),
      receivableAccountId: account('customer_receivable'),
      cashAccountId: account('cash'),
      lines: [oldLine],
    })
    const [gap] = await gaps()
    await api.inventory.numberStock({
      companyId,
      itemId: old.id,
      godowns: [{ godownName: gap.godownName, imeis: [{ imei1: A }] }],
    })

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
      lines: [oldLine],
    })

    // The returned phone is back in stock and still needs its number.
    expect((await gaps())[0].missing).toBe(1)
  })
})

describe('correcting a wrong IMEI', () => {
  async function bought() {
    const world = await seed()
    const bill = await world.buy([{ imei1: A }, { imei1: C }])
    const units = await world.api.inventory.listHandsets({ companyId })
    const unitId = units.find((unit) => unit.imei1 === A)?.id ?? ''
    const correct = (imei1: string, imei2 = '') =>
      world.api.inventory.correctHandset({ companyId, unitId, imei1, imei2 })
    return { ...world, bill, correct }
  }

  test('the handset and its purchase bill take the right number', async () => {
    const { api, bill, correct, statuses, sell } = await bought()

    await correct(B)

    expect(await statuses()).toEqual({ [B]: 'in_stock', [C]: 'in_stock' })
    const saved = await api.purchases.getById({ companyId, id: bill.id })
    expect(saved.lines[0].imeis).toEqual([
      { imei1: B, imei2: '' },
      { imei1: C, imei2: '' },
    ])
    await sell([{ imei1: B }])
  })

  test('a second number can be added while keeping the first', async () => {
    const { api, correct } = await bought()

    await correct(A, B)

    expect(
      await api.inventory.findHandset({ companyId, imei: B }),
    ).toMatchObject({ imei1: A, imei2: B })
  })

  test('an invalid, repeated or already used number is refused', async () => {
    const { correct, statuses } = await bought()

    await expect(correct('123')).rejects.toThrow('not a valid IMEI')
    await expect(correct(B, B)).rejects.toThrow('entered twice')
    await expect(correct(C)).rejects.toThrow('already recorded')
    expect(await statuses()).toEqual({ [A]: 'in_stock', [C]: 'in_stock' })
  })

  test('a sold handset keeps the number printed on its invoice', async () => {
    const { correct, sell, statuses } = await bought()
    await sell([{ imei1: A }])

    await expect(correct(B)).rejects.toThrow('in stock')
    expect(await statuses()).toEqual({ [A]: 'sold', [C]: 'in_stock' })
  })
})
