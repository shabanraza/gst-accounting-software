import Decimal from 'decimal.js'
import { beforeEach, describe, expect, test } from 'vitest'

import { setupDefaultChartOfAccounts } from '#/features/accounting/chart-of-accounts.ts'
import { InMemoryLedgerAccountRepository } from '#/features/accounting/ledger-account-store.ts'
import { InMemoryLedgerPostingRepository } from '#/features/accounting/ledger-posting-store.ts'
import { createPostingTransaction } from '#/features/accounting/posting-transaction.ts'
import { InMemoryAuditLogRepository } from '#/features/audit/audit-store.ts'
import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { InMemoryDashboardSummaryRepository } from '#/features/dashboard/dashboard-store.ts'
import { InMemoryDocumentSequenceRepository } from '#/features/documents/document-sequence-store.ts'
import { createFinancialYear } from '#/features/companies/financial-year-service.ts'
import { InMemoryFinancialYearRepository } from '#/features/companies/financial-year-store.ts'
import { InMemoryExpenseRepository } from '#/features/expenses/expense-store.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import { InMemoryItemUnitRepository } from '#/features/inventory/item-unit-store.ts'
import { recordStockMovement } from '#/features/inventory/stock-movement-service.ts'
import { InMemoryPartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-store.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import { InMemoryPaymentVoucherRepository } from '#/features/payments/payment-voucher-store.ts'
import { exactDiscountPercent } from '#/features/accounting/voucher-math.ts'
import { InMemoryPurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { createPurchasesRouter } from '#/features/purchases/purchase-router.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { InMemoryRecurringInvoiceRepository } from '#/features/sales/recurring-invoice-store.ts'
import { InMemorySalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'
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
const C = '352099001761481'

async function seed(options: { grnBillIds?: Array<string> } = {}) {
  const ledgers = new InMemoryLedgerAccountRepository()
  const units = new InMemoryItemUnitRepository()
  const tx = {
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
  const accounts = await setupDefaultChartOfAccounts(ledgers, {
    companyId,
    businessType: 'retail',
  })
  const account = (key: string) =>
    accounts.find((entry) => entry.systemKey === key)!.id
  const supplier = await createParty(tx.parties, {
    companyId,
    name: 'Test supplier',
    partyType: 'supplier',
    gstin: null,
    billingAddress: 'Test street, Pune',
    stateCode: '27',
    creditLimit: null,
    paymentTermsDays: 0,
    receivableAccountId: null,
    payableAccountId: account('supplier_payable'),
  })
  const item = (name: string, tracksImei: boolean) =>
    createItem(tx.items, {
      companyId,
      name,
      hsnCode: '8517',
      gstRate: '18.00',
      baseUnit: 'Nos',
      purchaseRate: '100.00',
      saleRate: '150.00',
      tracksInventory: true,
      tracksImei,
    })
  const cover = await item('Cover', false)
  const phone = await item('Phone', true)
  const financialYears = new InMemoryFinancialYearRepository()
  await createFinancialYear(financialYears, {
    companyId,
    startDate: '2026-04-01',
    isActive: true,
  })
  const router = createTRPCRouter({
    purchases: createPurchasesRouter(
      tx.bills,
      createPostingTransaction(tx, () => null),
      ledgers,
      {
        listByCompanyId: async () =>
          (options.grnBillIds ?? []).map((id) => ({
            grnNumber: 'GRN-1',
            convertedToBillId: id,
          })),
      },
      undefined,
      financialYears,
    ),
  })
  const api = router.createCaller(context).purchases

  const post = (
    line: {
      quantity: string
      rate: string
      itemId?: string
      imeis?: Array<{ imei1: string }>
    },
    extra: {
      replacesBillId?: string
      supplierBillNumber?: string
      payments?: Array<{ mode: 'cash' | 'upi'; amount: string }>
    } = {},
  ) =>
    api.postBill({
      companyId,
      companyStateCode: '27',
      financialYearStart: '2026-04-01',
      supplierId: supplier.id,
      supplierBillNumber: 'B-1',
      billDate: '2026-04-02',
      purchaseAccountId: account('purchase'),
      inputGstAccountId: account('input_gst'),
      payableAccountId: account('supplier_payable'),
      stockAccountId: account('stock_in_hand'),
      ...extra,
      lines: [
        {
          itemId: cover.id,
          description: 'Goods',
          unit: 'Nos',
          gstRate: '18.00',
          ...line,
        },
      ],
    })
  const ledgerBalance = async (key: string) =>
    (await tx.posting.listByCompanyId(companyId))
      .flatMap((entry) => entry.lines)
      .filter((line) => line.ledgerAccountId === account(key))
      .reduce(
        (sum, line) => sum.plus(line.debit).minus(line.credit),
        new Decimal(0),
      )
      .toFixed(2)
  const stock = async () => ({
    quantity: await tx.stock.getBalance(companyId, cover.id),
    value: await tx.stock.getValue(companyId, cover.id),
  })
  const use = (quantity: string) =>
    recordStockMovement(tx.stock, tx.stock, {
      companyId,
      itemId: cover.id,
      movementType: 'sale_out',
      quantity,
      unit: 'Nos',
      referenceType: 'test',
      referenceId: crypto.randomUUID(),
      occurredOn: '2026-04-03',
    })
  return { api, tx, units, post, ledgerBalance, stock, use, phone, cover }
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

describe('cancelling a purchase bill', () => {
  test('takes back the stock, the GST and what the supplier is owed', async () => {
    const { api, tx, post, ledgerBalance, stock } = await seed()
    const bill = await post({ quantity: '5', rate: '100' })

    const cancelled = await api.cancelBill({ companyId, id: bill.id })

    expect(cancelled).toMatchObject({
      status: 'cancelled',
      outstandingAmount: '0.00',
    })
    expect(await stock()).toEqual({ quantity: '0', value: '0.00' })
    for (const key of ['stock_in_hand', 'input_gst', 'supplier_payable']) {
      expect(await ledgerBalance(key), key).toBe('0.00')
    }
    expect(await tx.dashboard.get(companyId, '2026-04-02')).toMatchObject({
      purchaseTotal: '0.00',
      payableTotal: '0.00',
      stockInQuantity: '0',
    })
    const events = await tx.audit.listByCompanyId(companyId)
    expect(events.map((event) => event.action)).toContain(
      'purchase_bill.cancelled',
    )
  })

  test('hides the bill from reports but keeps it in the register', async () => {
    const { api, post } = await seed()
    const bill = await post({ quantity: '5', rate: '100' })
    await api.cancelBill({ companyId, id: bill.id })

    expect(await api.list({ companyId })).toEqual([])
    expect(await api.list({ companyId, includeCancelled: true })).toHaveLength(
      1,
    )
  })

  test('frees the bill number', async () => {
    const { api, post } = await seed()
    const bill = await post({ quantity: '5', rate: '100' })
    await api.cancelBill({ companyId, id: bill.id })
    await expect(post({ quantity: '4', rate: '100' })).resolves.toBeDefined()
  })

  test('is refused twice, for another company, and once goods are used', async () => {
    const { api, post, use } = await seed()
    const bill = await post({ quantity: '5', rate: '100' })
    await expect(
      api.cancelBill({ companyId: crypto.randomUUID(), id: bill.id }),
    ).rejects.toThrow()
    await api.cancelBill({ companyId, id: bill.id })
    await expect(api.cancelBill({ companyId, id: bill.id })).rejects.toThrow(
      'already cancelled',
    )

    const next = await post({ quantity: '5', rate: '100' })
    await use('2')
    await expect(api.cancelBill({ companyId, id: next.id })).rejects.toThrow(
      'already sold or used',
    )
  })

  test('is refused with a payment against the bill', async () => {
    const { api, tx, post } = await seed()
    const bill = await post({ quantity: '5', rate: '100' })
    await tx.bills.save({
      ...bill,
      outstandingAmount: '90.00',
      paymentStatus: 'Part paid',
    })
    await expect(api.cancelBill({ companyId, id: bill.id })).rejects.toThrow(
      'payment against it',
    )
    await expect(
      post({ quantity: '4', rate: '100' }, { replacesBillId: bill.id }),
    ).rejects.toThrow('payment against it')
  })

  test('is refused for a bill made from a goods receipt', async () => {
    const grnBillIds: Array<string> = []
    const { api, post } = await seed({ grnBillIds })
    const bill = await post({ quantity: '5', rate: '100' })
    grnBillIds.push(bill.id)
    await expect(api.cancelBill({ companyId, id: bill.id })).rejects.toThrow(
      'GRN-1',
    )
  })

  test('removes its handsets, unless one is sold', async () => {
    const { api, units, post, phone } = await seed()
    const line = {
      itemId: phone.id,
      quantity: '2',
      rate: '100',
      imeis: [{ imei1: A }, { imei1: C }],
    }
    const bill = await post(line)
    await api.cancelBill({ companyId, id: bill.id })
    expect(await units.listByCompanyId(companyId)).toEqual([])

    const next = await post(line)
    const [first] = await units.listByCompanyId(companyId)
    await units.transition(companyId, [first.id], 'in_stock', {
      status: 'sold',
      salesInvoiceId: crypto.randomUUID(),
    })
    await expect(api.cancelBill({ companyId, id: next.id })).rejects.toThrow(
      `IMEI ${first.imei1} is already sold`,
    )
  })
})

describe('editing a purchase bill', () => {
  test('replaces the bill under the same number', async () => {
    const { api, post, ledgerBalance, stock } = await seed()
    const bill = await post({ quantity: '5', rate: '100' })
    const edited = await post(
      { quantity: '4', rate: '110' },
      { replacesBillId: bill.id },
    )

    expect(edited.supplierBillNumber).toBe('B-1')
    expect(await stock()).toMatchObject({ quantity: '4' })
    expect((await api.list({ companyId })).map((row) => row.id)).toEqual([
      edited.id,
    ])
    expect(await ledgerBalance('supplier_payable')).toBe('-519.20')
    expect(await ledgerBalance('input_gst')).toBe('79.20')
    expect(await ledgerBalance('stock_in_hand')).toBe((await stock()).value)
  })

  test('works after part of the goods are sold, and stock still matches the books', async () => {
    const { post, use, ledgerBalance, stock } = await seed()
    const bill = await post({ quantity: '5', rate: '100' })
    const before = await ledgerBalance('stock_in_hand')
    const used = await use('2')
    await post({ quantity: '5', rate: '110' }, { replacesBillId: bill.id })

    const now = await stock()
    expect(now.quantity).toBe('3')
    // The test's own "sale" is not in the ledger, so take it off here.
    expect(before).toBe('500.00')
    expect(
      new Decimal(await ledgerBalance('stock_in_hand'))
        .minus(used.value)
        .toFixed(2),
    ).toBe(now.value)
  })

  test('cannot drop below what is already sold', async () => {
    const { post, use } = await seed()
    const bill = await post({ quantity: '5', rate: '100' })
    await use('3')
    await expect(
      post({ quantity: '2', rate: '100' }, { replacesBillId: bill.id }),
    ).rejects.toThrow('already sold or used')
  })

  test('keeps the same IMEI numbers', async () => {
    const { units, post, phone } = await seed()
    const line = {
      itemId: phone.id,
      quantity: '1',
      rate: '100',
      imeis: [{ imei1: A }],
    }
    const bill = await post(line)
    const edited = await post(
      { ...line, rate: '120' },
      { replacesBillId: bill.id },
    )
    expect(await units.listByCompanyId(companyId)).toMatchObject([
      { imei1: A, status: 'in_stock', purchaseBillId: edited.id },
    ])
  })
})

describe('exactDiscountPercent', () => {
  test('keeps a percent that already gives the discount', () => {
    expect(
      exactDiscountPercent({
        quantity: '2',
        rate: '100',
        discountPercent: '5.00',
        discountAmount: '10.00',
      }),
    ).toBe('5')
  })

  test('is precise when the stored percent was rounded', () => {
    const percent = exactDiscountPercent({
      quantity: '1',
      rate: '90000',
      discountPercent: '1.11',
      discountAmount: '1000.00',
    })
    expect(new Decimal(90000).mul(percent).div(100).toFixed(2)).toBe('1000.00')
  })
})

describe('paying while the bill is saved', () => {
  test('posts a payment against the bill and leaves the rest owing', async () => {
    const { post, tx, ledgerBalance } = await seed()

    const bill = await post(
      { quantity: '1', rate: '100.00' },
      { payments: [{ mode: 'cash', amount: '50' }] },
    )

    expect(bill.outstandingAmount).toBe('68.00')
    expect(await ledgerBalance('supplier_payable')).toBe('-68.00')
    expect(await ledgerBalance('cash')).toBe('-50.00')
    const vouchers = await tx.paymentVouchers.listByCompanyId(companyId)
    expect(vouchers.map(({ kind, amount }) => [kind, amount])).toEqual([
      ['payment', '50.00'],
    ])
  })

  test('refuses a UPI payment larger than the bill', async () => {
    const { post } = await seed()

    await expect(
      post(
        { quantity: '1', rate: '100.00' },
        { payments: [{ mode: 'upi', amount: '500' }] },
      ),
    ).rejects.toThrow('more than the bill total')
  })
})
