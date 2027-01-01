import { describe, expect, test } from 'vitest'

import { setupDefaultChartOfAccounts } from '#/features/accounting/chart-of-accounts.ts'
import { InMemoryLedgerAccountRepository } from '#/features/accounting/ledger-account-store.ts'
import { InMemoryLedgerPostingRepository } from '#/features/accounting/ledger-posting-store.ts'
import { createFinancialYear } from '#/features/companies/financial-year-service.ts'
import { InMemoryFinancialYearRepository } from '#/features/companies/financial-year-store.ts'
import { InMemoryDocumentSequenceRepository } from '#/features/documents/document-sequence-store.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import {
  getCurrentStock,
  recordStockMovement,
} from '#/features/inventory/stock-movement-service.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import { postPurchaseBill } from '#/features/purchases/purchase-bill-service.ts'
import { InMemoryPurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { postPurchaseReturn } from '#/features/returns/purchase-return-service.ts'
import { returnableItems } from '#/features/returns/returnable-items.ts'
import { postSalesReturn } from '#/features/returns/sales-return-service.ts'
import {
  cancelSalesInvoice,
  postSalesInvoice,
} from '#/features/sales/sales-invoice-service.ts'
import { InMemorySalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'

const companyId = 'company-1'

async function world() {
  const ledgerAccounts = new InMemoryLedgerAccountRepository()
  const posting = new InMemoryLedgerPostingRepository()
  const parties = new InMemoryPartyRepository()
  const items = new InMemoryItemRepository()
  const stock = new InMemoryStockStore()
  const invoices = new InMemorySalesInvoiceRepository()
  const bills = new InMemoryPurchaseBillRepository()
  const notes = new InMemoryCreditDebitNoteRepository()
  const sequences = new InMemoryDocumentSequenceRepository()
  const financialYears = new InMemoryFinancialYearRepository()
  await createFinancialYear(financialYears, {
    companyId,
    startDate: '2026-04-01',
  })
  const accounts = await setupDefaultChartOfAccounts(ledgerAccounts, {
    companyId,
    businessType: 'wholesale',
  })
  const account = (key: string) =>
    accounts.find((entry) => entry.systemKey === key)!.id
  const party = (name: string, partyType: 'customer' | 'supplier') =>
    createParty(parties, {
      companyId,
      name,
      partyType,
      gstin: null,
      billingAddress: '12 Market Road, Surat',
      stateCode: '27',
      creditLimit: null,
      paymentTermsDays: 30,
      receivableAccountId: account('customer_receivable'),
      payableAccountId: account('supplier_payable'),
    })
  const customer = await party('Noor Retailers', 'customer')
  const supplier = await party('Textile Mills', 'supplier')
  const item = await createItem(items, {
    companyId,
    name: 'Soap',
    hsnCode: '3401',
    gstRate: '18.00',
    baseUnit: 'PCS',
    alternateUnit: 'BOX',
    conversionFactor: '12',
    purchaseRate: '8.00',
    saleRate: '10.00',
    tracksInventory: true,
  })
  await recordStockMovement(stock, stock, {
    companyId,
    itemId: item.id,
    movementType: 'opening',
    quantity: '100',
    unit: 'PCS',
    referenceType: 'opening_stock',
    referenceId: 'opening-1',
    occurredOn: '2026-04-01',
    value: '800.00',
  })

  const line = (quantity: string, unit: string, rate: string) => ({
    itemId: item.id,
    description: 'Soap',
    quantity,
    unit,
    rate,
    gstRate: '18.00',
  })
  const deps = {
    invoices,
    bills,
    posting,
    stock,
    items,
    parties,
    notes,
    creditDebitNotes: notes,
    sequences,
    financialYears,
  }
  const sell = (lines: Array<ReturnType<typeof line>>) =>
    postSalesInvoice(deps, {
      companyId,
      companyStateCode: '27',
      customerId: customer.id,
      customerStateCode: '27',
      invoiceNumber: 'INV-1',
      invoiceDate: '2026-07-11',
      paymentMode: 'credit',
      salesAccountId: account('sales'),
      outputGstAccountId: account('output_gst'),
      receivableAccountId: account('customer_receivable'),
      cashAccountId: account('cash'),
      lines,
    })
  const buy = (lines: Array<ReturnType<typeof line>>) =>
    postPurchaseBill(deps, {
      companyId,
      companyStateCode: '27',
      financialYearStart: '2026-04-01',
      supplierId: supplier.id,
      supplierStateCode: '27',
      supplierBillNumber: 'SUP-1',
      billDate: '2026-07-10',
      purchaseAccountId: account('purchase'),
      inputGstAccountId: account('input_gst'),
      payableAccountId: account('supplier_payable'),
      stockAccountId: account('stock_in_hand'),
      lines,
    })
  const onHand = () => getCurrentStock(stock, companyId, item.id)
  return {
    deps,
    account,
    customer,
    supplier,
    item,
    line,
    sell,
    buy,
    onHand,
  }
}

describe('billing in a second unit', () => {
  test('a sale is priced per box and leaves stock in pieces', async () => {
    const context = await world()
    const invoice = await context.sell([context.line('2', 'BOX', '120.00')])

    expect(invoice.taxableAmount).toBe('240.00')
    expect(invoice.lines[0]).toMatchObject({
      quantity: '2',
      unit: 'BOX',
      unitFactor: '12',
    })
    expect(await context.onHand()).toBe('76')
    const moved = await context.deps.stock.listByReference(
      companyId,
      'sales_invoice',
      invoice.id,
    )
    expect(moved[0]).toMatchObject({ quantity: '24', unit: 'PCS' })

    await cancelSalesInvoice(context.deps, {
      companyId,
      invoiceId: invoice.id,
    })
    expect(await context.onHand()).toBe('100')
  })

  test('a purchase per box adds pieces at their landed cost', async () => {
    const context = await world()
    const bill = await context.buy([context.line('3', 'BOX', '96.00')])

    expect(bill.lines[0].unitFactor).toBe('12')
    expect(await context.onHand()).toBe('136')
    const moved = await context.deps.stock.listByReference(
      companyId,
      'purchase_bill',
      bill.id,
    )
    expect(moved[0]).toMatchObject({
      quantity: '36',
      unit: 'PCS',
      value: '288.00',
    })
  })

  test('a sales return in boxes brings the pieces back', async () => {
    const context = await world()
    const invoice = await context.sell([context.line('2', 'BOX', '120.00')])
    const result = await postSalesReturn(context.deps, {
      companyId,
      companyStateCode: '27',
      customerId: context.customer.id,
      customerStateCode: '27',
      salesInvoiceId: invoice.id,
      returnDate: '2026-07-12',
      salesAccountId: context.account('sales'),
      outputGstAccountId: context.account('output_gst'),
      receivableAccountId: context.account('customer_receivable'),
      lines: [context.line('1', 'BOX', '120.00')],
    })

    expect(result.taxableAmount).toBe('120.00')
    expect(await context.onHand()).toBe('88')
  })

  test('a return in pieces of a sale in boxes is priced per piece', async () => {
    const context = await world()
    const invoice = await context.sell([context.line('2', 'BOX', '120.00')])
    const result = await postSalesReturn(context.deps, {
      companyId,
      companyStateCode: '27',
      customerId: context.customer.id,
      customerStateCode: '27',
      salesInvoiceId: invoice.id,
      returnDate: '2026-07-12',
      salesAccountId: context.account('sales'),
      outputGstAccountId: context.account('output_gst'),
      receivableAccountId: context.account('customer_receivable'),
      lines: [context.line('6', 'PCS', '10.00')],
    })

    expect(result.taxableAmount).toBe('60.00')
    expect(await context.onHand()).toBe('82')
  })

  test('a purchase return in boxes takes the pieces out', async () => {
    const context = await world()
    const bill = await context.buy([context.line('3', 'BOX', '96.00')])
    const result = await postPurchaseReturn(context.deps, {
      companyId,
      companyStateCode: '27',
      supplierId: context.supplier.id,
      supplierStateCode: '27',
      purchaseBillId: bill.id,
      returnDate: '2026-07-12',
      purchaseAccountId: context.account('purchase'),
      inputGstAccountId: context.account('input_gst'),
      payableAccountId: context.account('supplier_payable'),
      lines: [context.line('1', 'BOX', '96.00')],
    })

    expect(result.taxableAmount).toBe('96.00')
    expect(await context.onHand()).toBe('124')
  })

  test('an item billed in both units is returned in the base unit', () => {
    const rows = returnableItems([
      {
        itemId: 'i',
        quantity: '1',
        unit: 'BOX',
        unitFactor: '12',
        rate: '120.00',
      },
      {
        itemId: 'i',
        quantity: '3',
        unit: 'PCS',
        unitFactor: '1',
        rate: '10.00',
      },
    ])
    expect(rows).toEqual([
      {
        billed: '15',
        line: expect.objectContaining({ unit: 'PCS', rate: '10.00' }),
      },
    ])
  })
})
