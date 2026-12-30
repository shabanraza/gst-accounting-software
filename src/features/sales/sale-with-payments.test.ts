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
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import { InMemoryItemUnitRepository } from '#/features/inventory/item-unit-store.ts'
import { recordStockMovements } from '#/features/inventory/stock-movement-service.ts'
import { InMemoryPartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-store.ts'
import {
  createParty,
  ensureWalkInCustomer,
} from '#/features/parties/party-service.ts'
import { buildPartyStatement } from '#/features/parties/party-statement-service.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import {
  cancelPaymentVoucher,
  postPaymentVoucher,
} from '#/features/payments/payment-voucher-service.ts'
import { InMemoryPaymentVoucherRepository } from '#/features/payments/payment-voucher-store.ts'
import { InMemoryPurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { InMemoryRecurringInvoiceRepository } from '#/features/sales/recurring-invoice-store.ts'
import { InMemorySalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'
import { createSalesRouter } from '#/features/sales/sales-router.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

import type { SalePaymentInput } from '#/features/sales/sale-payments.ts'

const userId = crypto.randomUUID()
const companyId = crypto.randomUUID()
const IMEI = '490154203237518'

async function seed() {
  const audit = new InMemoryAuditLogRepository()
  const ledgers = new InMemoryLedgerAccountRepository()
  const financialYears = new InMemoryFinancialYearRepository()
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
    audit,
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

  const customer = await createParty(repositories.parties, {
    companyId,
    name: 'Ravi',
    partyType: 'customer',
    gstin: null,
    stateCode: '27',
    creditLimit: '500.00',
    paymentTermsDays: 0,
    receivableAccountId: key('customer_receivable'),
    payableAccountId: null,
  })
  const { party: walkIn } = await ensureWalkInCustomer(repositories.parties, {
    companyId,
    stateCode: '27',
    receivableAccountId: key('customer_receivable'),
  })
  const phone = await createItem(repositories.items, {
    companyId,
    name: 'Phone',
    hsnCode: '8517',
    gstRate: '18.00',
    baseUnit: 'nos',
    purchaseRate: '700.00',
    saleRate: '1000.00',
    tracksInventory: true,
    tracksImei: true,
  })
  await recordStockMovements(repositories.stock, repositories.stock, [
    {
      companyId,
      itemId: phone.id,
      movementType: 'purchase_in',
      quantity: '1',
      unit: 'nos',
      referenceType: 'purchase_bill',
      referenceId: crypto.randomUUID(),
      occurredOn: '2026-07-01',
      value: '700.00',
    },
  ])
  await units.createMany([
    {
      id: crypto.randomUUID(),
      companyId,
      itemId: phone.id,
      imei1: IMEI,
      status: 'in_stock',
      godownName: null,
      purchaseBillId: null,
      salesInvoiceId: null,
      createdAt: new Date(),
    } as unknown as Parameters<typeof units.createMany>[0][number],
  ])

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
  })
  const caller = router.createCaller({
    session: {
      user: { id: userId, email: 'owner@example.com', name: 'Owner' },
      session: { id: crypto.randomUUID(), userId },
    },
    request: new Request('http://localhost/api/trpc'),
  })

  const post = (
    payments: Array<SalePaymentInput> | undefined,
    extra: {
      customerId?: string
      replacesInvoiceId?: string
      rate?: string
    } = {},
  ) =>
    caller.sales.postInvoice({
      companyId,
      companyStateCode: '27',
      companyGstin: '27AABCU9603R1ZM',
      companyAddressLine1: 'MG Road',
      customerId: extra.customerId ?? customer.id,
      customerStateCode: '27',
      placeOfSupply: '27',
      financialYearId: year.id,
      series: 'INV',
      invoiceDate: '2026-07-05',
      paymentMode: 'credit',
      payments,
      salesAccountId: key('sales'),
      outputGstAccountId: key('output_gst'),
      receivableAccountId: key('customer_receivable'),
      cashAccountId: key('cash'),
      cogsAccountId: key('cogs'),
      stockAccountId: key('stock_in_hand'),
      replacesInvoiceId: extra.replacesInvoiceId,
      lines: [
        {
          itemId: phone.id,
          description: 'Phone',
          quantity: '1',
          unit: 'nos',
          rate: extra.rate ?? '1000.00',
          gstRate: '18.00',
          imeis: [{ imei1: IMEI }],
        },
      ],
    })

  /** Debit less credit of one system ledger. */
  const balance = async (systemKey: string) =>
    (await repositories.posting.listByCompanyId(companyId))
      .flatMap((entry) => entry.lines)
      .filter((line) => line.ledgerAccountId === key(systemKey))
      .reduce((sum, line) => sum + Number(line.debit) - Number(line.credit), 0)

  const voucherDeps = { ...repositories, ledgers, financialYears }
  return {
    ...repositories,
    caller,
    customer,
    walkIn,
    phone,
    post,
    balance,
    key,
    voucherDeps,
  }
}

const split: Array<SalePaymentInput> = [
  { mode: 'cash', amount: '600' },
  { mode: 'upi', amount: '580', reference: 'UTR1' },
]

describe('a sale paid while it is billed', () => {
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

  test('split payment settles the bill through two receipts', async () => {
    const shop = await seed()
    const invoice = await shop.post(split)

    expect(invoice).toMatchObject({
      totalAmount: '1180.00',
      totalGstAmount: '180.00',
      outstandingAmount: '0.00',
      paymentStatus: 'Paid',
      paymentMode: 'credit',
    })
    expect(invoice.payments).toMatchObject([
      { mode: 'cash', amount: '600.00', voucherNumber: 'RCT-0001' },
      { mode: 'upi', amount: '580.00', voucherNumber: 'RCT-0002' },
    ])
    expect(await shop.balance('cash')).toBe(600)
    expect(await shop.balance('bank')).toBe(580)
    expect(await shop.balance('customer_receivable')).toBe(0)
    expect(await shop.balance('sales')).toBe(-1000)
    expect(await shop.balance('output_gst')).toBe(-180)

    const stored = await shop.caller.sales.getById({
      companyId,
      id: invoice.id,
    })
    expect(stored.payments).toHaveLength(2)

    const statement = await buildPartyStatement(
      {
        ...shop,
        notes: shop.creditDebitNotes,
        vouchers: shop.paymentVouchers,
        postings: shop.posting,
      },
      {
        companyId,
        partyId: shop.customer.id,
        from: '2026-04-01',
        to: '2027-03-31',
      },
    )
    expect(statement.closingBalance.amount).toBe('0.00')
    expect(statement.rows).toHaveLength(3)
  })

  test('cash for the whole bill is a cash sale and change is not posted', async () => {
    const shop = await seed()
    const invoice = await shop.post([{ mode: 'cash', amount: '2000' }], {
      customerId: shop.walkIn.id,
    })
    expect(invoice).toMatchObject({
      paymentMode: 'cash',
      paymentStatus: 'Paid',
    })
    expect(await shop.balance('cash')).toBe(1180)
    expect(await shop.paymentVouchers.listByCompanyId(companyId)).toEqual([])
  })

  test('part payment leaves the rest due, within the credit limit', async () => {
    const shop = await seed()
    // 1180 is above the 500 limit, but only 400 stays on credit.
    const invoice = await shop.post([{ mode: 'card', amount: '780' }])
    expect(invoice).toMatchObject({
      outstandingAmount: '400.00',
      paymentStatus: 'Part paid',
    })
    expect(await shop.balance('customer_receivable')).toBe(400)
    const day = await shop.dashboard.get(companyId, '2026-07-05')
    expect(day?.receivableTotal).toBe('400.00')
  })

  test('a walk-in customer cannot leave a balance', async () => {
    const shop = await seed()
    for (const payments of [undefined, [], split.slice(1)]) {
      await expect(
        shop.post(payments, { customerId: shop.walkIn.id }),
      ).rejects.toThrow(/pay in full/)
    }
  })

  test('cancelling gives back the money, the stock and the phone', async () => {
    const shop = await seed()
    const invoice = await shop.post(split)
    const [soldPhone] = await shop.units.listByCompanyId(companyId)
    expect(soldPhone.status).toBe('sold')

    const cancelled = await shop.caller.sales.cancelInvoice({
      companyId,
      id: invoice.id,
    })
    expect(cancelled.status).toBe('cancelled')
    for (const ledger of [
      'cash',
      'bank',
      'customer_receivable',
      'sales',
      'output_gst',
      'cogs',
    ]) {
      expect(await shop.balance(ledger), ledger).toBe(0)
    }
    const vouchers = await shop.paymentVouchers.listByCompanyId(companyId)
    expect(vouchers.map((voucher) => voucher.status)).toEqual([
      'cancelled',
      'cancelled',
    ])
    expect((await shop.units.listByCompanyId(companyId))[0].status).toBe(
      'in_stock',
    )
    const day = await shop.dashboard.get(companyId, '2026-07-05')
    expect(Number(day?.receivableTotal)).toBe(0)
    const actions = (await shop.audit.listByCompanyId(companyId)).map(
      (event) => event.action,
    )
    expect(
      actions.filter((action) => action === 'receipt.cancelled'),
    ).toHaveLength(2)
  })

  test('a later receipt still blocks cancelling and editing', async () => {
    const shop = await seed()
    const invoice = await shop.post([{ mode: 'upi', amount: '780' }])
    await postPaymentVoucher(shop.voucherDeps, {
      companyId,
      kind: 'receipt',
      partyId: shop.customer.id,
      voucherDate: '2026-07-06',
      mode: 'cash',
      cashBankAccountId: shop.key('cash'),
      amount: '100.00',
      allocations: [{ documentId: invoice.id, amount: '100.00' }],
    })
    await expect(
      shop.caller.sales.cancelInvoice({ companyId, id: invoice.id }),
    ).rejects.toThrow(/Cancel the receipt first/)
    await expect(
      shop.post(split, { replacesInvoiceId: invoice.id }),
    ).rejects.toThrow(/cannot be edited/)
  })

  test('a receipt cancelled on its own leaves the bill due and cancellable', async () => {
    const shop = await seed()
    const invoice = await shop.post(split)
    await cancelPaymentVoucher(shop.voucherDeps, {
      companyId,
      voucherId: invoice.payments![1].voucherId,
    })
    const after = await shop.caller.sales.getById({ companyId, id: invoice.id })
    expect(after.outstandingAmount).toBe('580.00')
    expect(after.payments?.map((payment) => payment.cancelled)).toEqual([
      undefined,
      true,
    ])
    await shop.caller.sales.cancelInvoice({ companyId, id: invoice.id })
    expect(await shop.balance('cash')).toBe(0)
    expect(await shop.balance('bank')).toBe(0)
  })

  test('editing replaces the receipts with the new payments', async () => {
    const shop = await seed()
    const invoice = await shop.post(split)
    const edited = await shop.post([{ mode: 'upi', amount: '2360' }], {
      replacesInvoiceId: invoice.id,
      rate: '2000.00',
    })
    expect(edited).toMatchObject({
      totalAmount: '2360.00',
      paymentStatus: 'Paid',
    })
    expect(await shop.balance('cash')).toBe(0)
    expect(await shop.balance('bank')).toBe(2360)
    expect(await shop.balance('customer_receivable')).toBe(0)
  })

  test('an edit that sends no payments keeps the money already taken', async () => {
    const shop = await seed()
    const invoice = await shop.post(split)
    const edited = await shop.post(undefined, {
      replacesInvoiceId: invoice.id,
      rate: '1100.00',
    })
    expect(edited.outstandingAmount).toBe('118.00')
    expect(await shop.balance('cash')).toBe(600)
    expect(await shop.balance('bank')).toBe(580)
  })

  test('the walk-in customer is added once', async () => {
    const shop = await seed()
    const again = await ensureWalkInCustomer(shop.parties, {
      companyId,
      stateCode: '27',
      receivableAccountId: shop.key('customer_receivable'),
    })
    expect(again).toMatchObject({
      created: false,
      party: { id: shop.walkIn.id },
    })
  })
})
