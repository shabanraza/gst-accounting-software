import { InMemoryAuditLogRepository } from '#/features/audit/audit-store.ts'
import { setupDefaultChartOfAccounts } from '#/features/accounting/chart-of-accounts.ts'
import { InMemoryLedgerAccountRepository } from '#/features/accounting/ledger-account-store.ts'
import { InMemoryLedgerPostingRepository } from '#/features/accounting/ledger-posting-store.ts'
import {
  cancelCashBankEntry,
  postTransfer,
  saveBankAccount,
} from '#/features/banking/cash-bank-service.ts'
import { InMemoryCashBankRepository } from '#/features/banking/cash-bank-store.ts'
import { InMemoryFinancialYearRepository } from '#/features/companies/financial-year-store.ts'
import { InMemoryDashboardSummaryRepository } from '#/features/dashboard/dashboard-store.ts'
import { InMemoryDocumentSequenceRepository } from '#/features/documents/document-sequence-store.ts'
import {
  cancelExpense,
  postExpense,
} from '#/features/expenses/expense-service.ts'
import { InMemoryExpenseRepository } from '#/features/expenses/expense-store.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import {
  cancelManufacture,
  postManufacture,
} from '#/features/inventory/manufacturing-service.ts'
import { setPartyOpeningBalance } from '#/features/parties/party-opening-balance-service.ts'
import { InMemoryPartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-store.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import {
  cancelPaymentVoucher,
  clearCheque,
  postPaymentVoucher,
} from '#/features/payments/payment-voucher-service.ts'
import { InMemoryPaymentVoucherRepository } from '#/features/payments/payment-voucher-store.ts'
import { cancelPurchaseBill } from '#/features/purchases/purchase-bill-cancel-service.ts'
import { postPurchaseBill } from '#/features/purchases/purchase-bill-service.ts'
import { InMemoryPurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { createPurchaseOrder } from '#/features/purchases/purchase-order-service.ts'
import { InMemoryRecurringInvoiceRepository } from '#/features/sales/recurring-invoice-store.ts'
import { InMemoryPurchaseOrderRepository } from '#/features/purchases/purchase-order-store.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { postPurchaseReturn } from '#/features/returns/purchase-return-service.ts'
import { postSalesReturn } from '#/features/returns/sales-return-service.ts'
import { createSalesDocument } from '#/features/sales-documents/sales-document-service.ts'
import { InMemorySalesDocumentRepository } from '#/features/sales-documents/sales-document-store.ts'
import {
  cancelSalesInvoice,
  postSalesInvoice,
} from '#/features/sales/sales-invoice-service.ts'
import { postSalesInvoiceWithEffects } from '#/features/sales/sales-router.ts'
import { InMemorySalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'

import type { PostPurchaseBillInput } from '#/features/purchases/purchase-bill-service.ts'
import type { ReportRepositories } from '#/features/reports/report-sources.ts'
import type { PostSalesInvoiceInput } from '#/features/sales/sales-invoice-service.ts'

/** Lets each document carry its own time, as real entries do. */
const tick = () => new Promise((resolve) => setTimeout(resolve, 3))

type WorldLine = {
  item: string
  quantity: string
  rate: string
  gstRate?: string
  discountPercent?: string
}

/** A small shop with its books posted through the real services (tests). */
export async function createReportWorld() {
  const companyId = crypto.randomUUID()
  const ledgers = new InMemoryLedgerAccountRepository()
  const financialYears = new InMemoryFinancialYearRepository()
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
    creditDebitNotes: notes,
    notes,
    cashBank: new InMemoryCashBankRepository(),
    recurringInvoices: new InMemoryRecurringInvoiceRepository(),
    audit: new InMemoryAuditLogRepository(),
    ledgers,
    financialYears,
  }
  const salesDocuments = new InMemorySalesDocumentRepository()
  const purchaseOrders = new InMemoryPurchaseOrderRepository()
  for (const [startDate, endDate, isActive] of [
    ['2025-04-01', '2026-03-31', false],
    ['2026-04-01', '2027-03-31', true],
  ] as const) {
    await financialYears.create({
      id: crypto.randomUUID(),
      companyId,
      startDate,
      endDate,
      isActive,
      createdAt: new Date(),
    })
  }
  const accounts = await setupDefaultChartOfAccounts(ledgers, {
    companyId,
    businessType: 'retail',
  })
  const account = (key: string) =>
    accounts.find((entry) => entry.systemKey === key)?.id ?? ''

  const parties = new Map<string, string>()
  const party = async (name: string, partyType: 'customer' | 'supplier') => {
    const created = await createParty(repositories.parties, {
      companyId,
      name,
      partyType,
      gstin: null,
      billingAddress: 'Station road, Pune',
      stateCode: '27',
      creditLimit: null,
      paymentTermsDays: 0,
      receivableAccountId: account('customer_receivable'),
      payableAccountId: account('supplier_payable'),
    })
    parties.set(name, created.id)
    return created.id
  }
  const items = new Map<string, string>()
  const item = async (
    name: string,
    extra: {
      itemGroup?: string
      gstRate?: string
      hsnCode?: string
      tracksInventory?: boolean
      reorderLevel?: string
    } = {},
  ) => {
    const created = await createItem(repositories.items, {
      companyId,
      name,
      hsnCode: '8517',
      gstRate: '18.00',
      baseUnit: 'Nos',
      purchaseRate: '1.00',
      saleRate: '150.00',
      tracksInventory: true,
      ...extra,
    })
    items.set(name, created.id)
    return created.id
  }
  const idOf = (map: Map<string, string>, name: string) => {
    const id = map.get(name)
    if (!id) throw new Error(`Unknown name: ${name}`)
    return id
  }
  const toLines = (lines: Array<WorldLine>) =>
    lines.map((line) => ({
      itemId: idOf(items, line.item),
      description: line.item,
      quantity: line.quantity,
      unit: 'Nos',
      rate: line.rate,
      gstRate: line.gstRate ?? '18.00',
      discountPercent: line.discountPercent,
    }))

  const buy = async (
    date: string,
    supplier: string,
    number: string,
    lines: Array<WorldLine>,
    extra: Partial<PostPurchaseBillInput> = {},
  ) => {
    await tick()
    return postPurchaseBill(repositories, {
      companyId,
      companyStateCode: '27',
      financialYearStart: '2026-04-01',
      supplierId: idOf(parties, supplier),
      supplierBillNumber: number,
      billDate: date,
      purchaseAccountId: account('purchase'),
      inputGstAccountId: account('input_gst'),
      payableAccountId: account('supplier_payable'),
      stockAccountId: account('stock_in_hand'),
      lines: toLines(lines),
      ...extra,
    })
  }
  const sell = async (
    date: string,
    customer: string,
    number: string,
    lines: Array<WorldLine>,
    extra: Partial<PostSalesInvoiceInput> = {},
  ) => {
    await tick()
    const request = {
      companyId,
      companyStateCode: '27',
      customerId: idOf(parties, customer),
      customerStateCode: '27',
      invoiceNumber: number,
      invoiceDate: date,
      paymentMode: 'credit' as const,
      salesAccountId: account('sales'),
      outputGstAccountId: account('output_gst'),
      receivableAccountId: account('customer_receivable'),
      cashAccountId: account('cash'),
      cogsAccountId: account('cogs'),
      stockAccountId: account('stock_in_hand'),
      lines: toLines(lines),
      ...extra,
    }
    return extra.payments
      ? postSalesInvoiceWithEffects(
          repositories,
          request,
          crypto.randomUUID(),
          { ledgers, financialYears },
        )
      : postSalesInvoice(repositories, request)
  }
  const returnSale = async (
    date: string,
    invoiceId: string,
    lines: Array<WorldLine>,
  ) => {
    await tick()
    const invoice = await repositories.invoices.findById(invoiceId)
    return postSalesReturn(repositories, {
      companyId,
      companyStateCode: '27',
      customerId: invoice?.customerId ?? '',
      customerStateCode: '27',
      salesInvoiceId: invoiceId,
      returnDate: date,
      salesAccountId: account('sales'),
      outputGstAccountId: account('output_gst'),
      receivableAccountId: account('customer_receivable'),
      stockAccountId: account('stock_in_hand'),
      cogsAccountId: account('cogs'),
      lines: toLines(lines),
    })
  }
  const returnPurchase = async (
    date: string,
    billId: string,
    lines: Array<WorldLine>,
  ) => {
    await tick()
    const bill = await repositories.bills.findById(billId)
    return postPurchaseReturn(repositories, {
      companyId,
      companyStateCode: '27',
      supplierId: bill?.supplierId ?? '',
      supplierStateCode: '27',
      purchaseBillId: billId,
      returnDate: date,
      purchaseAccountId: account('purchase'),
      inputGstAccountId: account('input_gst'),
      payableAccountId: account('supplier_payable'),
      stockAccountId: account('stock_in_hand'),
      lines: toLines(lines),
    })
  }
  const pay = async (
    date: string,
    kind: 'receipt' | 'payment',
    name: string,
    amount: string,
    extra: {
      documentId?: string
      mode?: 'cash' | 'cheque'
      allocate?: string
    } = {},
  ) => {
    await tick()
    return postPaymentVoucher(repositories, {
      companyId,
      kind,
      partyId: idOf(parties, name),
      voucherDate: date,
      mode: extra.mode ?? 'cash',
      cashBankAccountId: extra.mode === 'cheque' ? undefined : account('cash'),
      amount,
      allocations: extra.documentId
        ? [{ documentId: extra.documentId, amount: extra.allocate ?? amount }]
        : [],
    })
  }
  const spend = async (
    date: string,
    narration: string,
    amount: string,
    extra: { gstRate?: string; claimItc?: boolean } = {},
  ) => {
    await tick()
    return postExpense(repositories.expenses, repositories.posting, {
      companyId,
      expenseDate: date,
      narration,
      amount,
      expenseAccountId: account('expenses'),
      paymentAccountId: account('cash'),
      ...(extra.claimItc
        ? {
            supplierGstin: '27AAPFU0939F1ZV',
            supplierName: 'Office shop',
            billNumber: 'E-1',
            inputGstAccountId: account('input_gst'),
          }
        : {}),
      ...extra,
    })
  }

  return {
    companyId,
    repositories,
    salesDocuments,
    purchaseOrders,
    account,
    party,
    item,
    partyId: (name: string) => idOf(parties, name),
    itemId: (name: string) => idOf(items, name),
    buy,
    sell,
    returnSale,
    returnPurchase,
    pay,
    spend,
    tick,
    cancelSale: (invoiceId: string) =>
      cancelSalesInvoice(repositories, { companyId, invoiceId }),
    cancelPurchase: (billId: string) =>
      cancelPurchaseBill(repositories, {
        companyId,
        billId,
        purchaseAccountId: account('purchase'),
        stockAccountId: account('stock_in_hand'),
      }),
    cancelVoucher: (voucherId: string) =>
      cancelPaymentVoucher(repositories, { companyId, voucherId }),
    cancelSpend: (expenseId: string) =>
      cancelExpense(repositories.expenses, repositories.posting, {
        companyId,
        expenseId,
      }),
    reports: {
      ...repositories,
      postings: repositories.posting,
      vouchers: repositories.paymentVouchers,
      salesDocuments,
      purchaseOrders,
    } satisfies ReportRepositories,
  }
}

/** A month of trading that touches every kind of entry the reports read. */
export async function seedReportWorld() {
  const world = await createReportWorld()
  const { companyId, repositories, account } = world
  await world.party('Asha Stores', 'customer')
  await world.party('Bharat Traders', 'customer')
  await world.party('Textile Mills', 'supplier')
  await world.item('Phone', { itemGroup: 'Mobiles', reorderLevel: '20' })
  await world.item('Cover', { gstRate: '12.00', hsnCode: '3926' })
  await world.item('Fitting', { hsnCode: '9987', tracksInventory: false })

  await setPartyOpeningBalance(repositories, {
    companyId,
    partyId: world.partyId('Bharat Traders'),
    side: 'receivable',
    amount: '250.00',
  })
  const bill = await world.buy(
    '2026-04-02',
    'Textile Mills',
    'B-9',
    [
      { item: 'Phone', quantity: '10', rate: '100', discountPercent: '5' },
      { item: 'Cover', quantity: '30', rate: '7.77', gstRate: '12.00' },
    ],
    { freight: '55.00', billDiscount: '5.00' },
  )
  await world.buy('2026-05-04', 'Textile Mills', 'B-10', [
    { item: 'Phone', quantity: '10', rate: '130' },
    { item: 'Fitting', quantity: '1', rate: '40' },
  ])
  const wrongBill = await world.buy('2026-05-05', 'Textile Mills', 'B-11', [
    { item: 'Cover', quantity: '3', rate: '9', gstRate: '12.00' },
  ])
  await world.cancelPurchase(wrongBill.id)
  await world.returnPurchase('2026-05-06', bill.id, [
    { item: 'Cover', quantity: '4', rate: '7.77', gstRate: '12.00' },
  ])

  const first = await world.sell(
    '2026-04-10',
    'Asha Stores',
    'INV-9',
    [
      { item: 'Phone', quantity: '3', rate: '199.99', discountPercent: '10' },
      { item: 'Cover', quantity: '7', rate: '15.35', gstRate: '12.00' },
      { item: 'Fitting', quantity: '1', rate: '60' },
    ],
    { freight: '20.00', billDiscount: '7.50', roundOff: '0.21' },
  )
  await world.sell(
    '2026-05-10',
    'Bharat Traders',
    'INV-10',
    [{ item: 'Phone', quantity: '4', rate: '175' }],
    { paymentMode: 'cash' },
  )
  const wrongSale = await world.sell(
    '2026-05-11',
    'Asha Stores',
    'INV-11',
    [{ item: 'Phone', quantity: '2', rate: '500' }],
    { paymentMode: 'cash' },
  )
  await world.cancelSale(wrongSale.id)
  const second = await world.sell('2026-05-12', 'Asha Stores', 'INV-12', [
    { item: 'Cover', quantity: '5', rate: '20', gstRate: '12.00' },
    { item: 'Phone', quantity: '1', rate: '210' },
  ])
  // An April sale returned in May: May's profit must carry it.
  await world.returnSale('2026-05-15', first.id, [
    { item: 'Phone', quantity: '1', rate: '199.99' },
    { item: 'Cover', quantity: '3', rate: '15.35', gstRate: '12.00' },
  ])
  await world.returnSale('2026-05-15', second.id, [
    { item: 'Cover', quantity: '2', rate: '20', gstRate: '12.00' },
  ])

  await world.pay('2026-05-16', 'receipt', 'Asha Stores', '150.00', {
    documentId: second.id,
    allocate: '100.00',
  })
  const wrongReceipt = await world.pay(
    '2026-05-17',
    'receipt',
    'Asha Stores',
    '99.00',
  )
  await world.cancelVoucher(wrongReceipt.id)
  await world.pay('2026-05-18', 'payment', 'Textile Mills', '400.00', {
    documentId: bill.id,
  })
  const bank = await saveBankAccount(repositories, {
    companyId,
    name: 'Shop bank',
    openingBalance: '1000.00',
    openingDate: '2026-04-01',
  })
  const cheque = await world.pay(
    '2026-05-19',
    'receipt',
    'Bharat Traders',
    '80.00',
    { mode: 'cheque' },
  )
  await world.pay('2026-05-19', 'receipt', 'Bharat Traders', '70.00', {
    mode: 'cheque',
  })
  await clearCheque(repositories, {
    companyId,
    voucherId: cheque.id,
    accountId: bank.ledgerAccountId,
    clearedDate: '2026-05-21',
  })
  await world.spend('2026-04-20', 'April rent', '300.00')
  await world.spend('2026-05-20', 'Stationery', '100.00', {
    gstRate: '18.00',
    claimItc: true,
  })
  const wrongExpense = await world.spend('2026-05-21', 'Typed twice', '45.00')
  await world.cancelSpend(wrongExpense.id)
  const transfer = {
    companyId,
    fromAccountId: account('cash'),
    toAccountId: bank.ledgerAccountId,
    amount: '60.00',
    entryDate: '2026-05-22',
  }
  await postTransfer(repositories, transfer)
  const wrongTransfer = await postTransfer(repositories, transfer)
  await cancelCashBankEntry(repositories, {
    companyId,
    entryId: wrongTransfer.id,
  })

  // 70.80 with GST: part UPI, part cash, and 10.80 still due.
  await world.sell(
    '2026-05-25',
    'Asha Stores',
    'INV-13',
    [{ item: 'Fitting', quantity: '1', rate: '60' }],
    {
      payments: [
        { mode: 'upi', amount: '40.00' },
        { mode: 'cash', amount: '20.00' },
      ],
    },
  )

  const orderLines = [
    {
      itemId: world.itemId('Phone'),
      description: 'Phone',
      quantity: '2',
      unit: 'Nos',
      rate: '150',
      gstRate: '18.00',
    },
  ]
  await createSalesDocument(world.salesDocuments, repositories.sequences, {
    companyId,
    documentType: 'sales_order',
    documentNumber: 'SO-1',
    documentDate: '2026-05-23',
    customerId: world.partyId('Asha Stores'),
    lines: orderLines,
  })
  await createPurchaseOrder(world.purchaseOrders, {
    companyId,
    supplierId: world.partyId('Textile Mills'),
    orderNumber: 'PO-1',
    orderDate: '2026-05-24',
    lines: orderLines,
  })
  // Made and then cancelled: it must show in no report.
  const making = {
    stock: repositories.stock,
    items: repositories.items,
    sequences: repositories.sequences,
    financialYears: repositories.financialYears,
    posting: repositories.posting,
    ledgers: repositories.ledgers,
  }
  const { documentNumber } = await postManufacture(making, {
    companyId,
    date: '2026-05-25',
    itemId: world.itemId('Cover'),
    quantity: '1',
    materials: [{ itemId: world.itemId('Phone'), quantity: '1' }],
  })
  await cancelManufacture(making, { companyId, documentNumber })
  return { ...world, bankAccountId: bank.ledgerAccountId, first, second, bill }
}
