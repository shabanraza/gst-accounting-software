import Decimal from 'decimal.js'

import { splitIntraStateGst } from '#/features/gst/gst-calculator.ts'
import { hsnLineOf } from '#/features/gst/hsn-summary-service.ts'

import { purchaseValue } from '#/features/purchases/purchase-bill-service.ts'
import { saleValue } from '#/features/sales/sales-invoice-service.ts'
import type { ExpenseRepository } from '#/features/expenses/expense-service.ts'
import type { ItemRepository } from '#/features/inventory/item-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import type { CreditDebitNoteRepository } from '#/features/returns/credit-debit-note-service.ts'
import type { SalesInvoiceRepository } from '#/features/sales/sales-invoice-service.ts'
import type { GstReportDocument } from '#/features/gst/gst-report-types.ts'

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

function taxSplit(
  companyStateCode: string,
  placeOfSupply: string,
  totalGstAmount: string,
) {
  const supplyType: GstReportDocument['supplyType'] =
    placeOfSupply === companyStateCode ? 'intra_state' : 'inter_state'
  const split = splitIntraStateGst(totalGstAmount)
  return {
    placeOfSupply,
    supplyType,
    cgstAmount: supplyType === 'intra_state' ? split.cgst : '0.00',
    sgstAmount: supplyType === 'intra_state' ? split.sgst : '0.00',
    igstAmount: supplyType === 'inter_state' ? totalGstAmount : '0.00',
  }
}

export async function buildGstDocuments(input: {
  companyId: string
  companyStateCode: string
  invoices: SalesInvoiceRepository
  bills: PurchaseBillRepository
  parties: PartyRepository
  notes: CreditDebitNoteRepository
  /** Needed only for the GSTR-1 HSN summary. */
  items?: ItemRepository
  /** Expenses whose GST is claimed count as inward supplies. */
  expenses?: Pick<ExpenseRepository, 'listByCompanyId'>
}): Promise<Array<GstReportDocument>> {
  const [sales, purchases, partyList, notes, items, expenses] =
    await Promise.all([
      input.invoices.listByCompanyId(input.companyId),
      input.bills.listByCompanyId(input.companyId),
      input.parties.listByCompanyId(input.companyId),
      input.notes.listByCompanyId(input.companyId),
      input.items?.listByCompanyId(input.companyId),
      input.expenses?.listByCompanyId(input.companyId),
    ])
  const partyById = new Map(partyList.map((party) => [party.id, party]))
  const itemById = items && new Map(items.map((item) => [item.id, item]))
  const invoiceById = new Map(sales.map((invoice) => [invoice.id, invoice]))
  const billById = new Map(purchases.map((bill) => [bill.id, bill]))

  const activeSales = sales.filter((invoice) => invoice.status !== 'cancelled')

  const salesDocs: Array<GstReportDocument> = activeSales.map((invoice) => {
    const party = partyById.get(invoice.customerId)
    return {
      id: invoice.id,
      companyId: invoice.companyId,
      documentType: 'sales_invoice',
      documentDate: invoice.invoiceDate,
      partyGstin: party?.gstin ?? null,
      partyName: party?.name ?? 'Customer',
      ...taxSplit(
        input.companyStateCode,
        invoice.placeOfSupply || (party?.stateCode ?? input.companyStateCode),
        invoice.totalGstAmount,
      ),
      taxableAmount: invoice.taxableAmount,
      totalGstAmount: invoice.totalGstAmount,
      // TCS and TDS are income tax, outside the GST value of a bill.
      totalAmount: saleValue(invoice),
      invoiceNumber: invoice.invoiceNumber,
      reverseCharge: invoice.reverseCharge,
      rateLines: invoice.lines.map((line) => ({
        gstRate: line.gstRate,
        taxableAmount: line.taxableAmount,
        gstAmount: line.gstAmount,
      })),
      hsnLines: itemById
        ? invoice.lines.map((line) =>
            hsnLineOf(line, itemById.get(line.itemId)),
          )
        : undefined,
    }
  })

  const purchaseDocs: Array<GstReportDocument> = purchases.map((bill) => {
    const party = partyById.get(bill.supplierId)
    return {
      id: bill.id,
      companyId: bill.companyId,
      documentType: 'purchase_bill',
      documentDate: bill.billDate,
      partyGstin: party?.gstin ?? null,
      partyName: party?.name ?? 'Supplier',
      ...taxSplit(
        input.companyStateCode,
        party?.stateCode ?? input.companyStateCode,
        bill.totalGstAmount,
      ),
      taxableAmount: bill.taxableAmount,
      totalGstAmount: bill.totalGstAmount,
      totalAmount: purchaseValue(bill),
      invoiceNumber: bill.supplierBillNumber,
      reverseCharge: bill.reverseCharge,
    }
  })

  // Credit notes come from sales returns and debit notes from purchase returns;
  // each takes its place of supply from the invoice or bill it was issued against.
  const noteDocs: Array<GstReportDocument> = notes.map((note) => {
    const party = partyById.get(note.partyId)
    const partyState = party?.stateCode ?? input.companyStateCode
    const invoice =
      note.noteType === 'credit' && note.referenceDocumentId
        ? invoiceById.get(note.referenceDocumentId)
        : undefined
    const bill =
      note.noteType === 'debit' && note.referenceDocumentId
        ? billById.get(note.referenceDocumentId)
        : undefined
    const invoiceRates = new Set(invoice?.lines.map((line) => line.gstRate))
    const originalInvoice = invoice
      ? {
          invoiceNumber: invoice.invoiceNumber,
          documentDate: invoice.invoiceDate,
          totalAmount: saleValue(invoice),
        }
      : bill
        ? {
            invoiceNumber: bill.supplierBillNumber,
            documentDate: bill.billDate,
            totalAmount: purchaseValue(bill),
          }
        : undefined
    return {
      id: note.id,
      companyId: note.companyId,
      documentType: note.noteType === 'credit' ? 'credit_note' : 'debit_note',
      documentDate: note.noteDate,
      partyGstin: party?.gstin ?? null,
      partyName: party?.name ?? (bill ? 'Supplier' : 'Customer'),
      ...taxSplit(
        input.companyStateCode,
        invoice?.placeOfSupply || partyState,
        note.totalGstAmount,
      ),
      taxableAmount: note.taxableAmount,
      totalGstAmount: note.totalGstAmount,
      totalAmount: note.totalAmount,
      invoiceNumber: note.noteNumber,
      reverseCharge: invoice?.reverseCharge ?? bill?.reverseCharge,
      originalInvoice,
      // Notes keep totals only; a return against a one-rate invoice is at that rate.
      rateLines:
        invoiceRates.size === 1
          ? [
              {
                gstRate: [...invoiceRates][0],
                taxableAmount: note.taxableAmount,
                gstAmount: note.totalGstAmount,
              },
            ]
          : undefined,
    }
  })

  // Treated like purchase bills so the credit reaches GSTR-3B and the 2B match.
  const expenseDocs: Array<GstReportDocument> = (expenses ?? [])
    .filter(
      (expense) => expense.itcClaimed && new Decimal(expense.gstAmount).gt(0),
    )
    .map((expense) => ({
      id: expense.id,
      companyId: expense.companyId,
      documentType: 'purchase_bill',
      documentDate: expense.expenseDate,
      partyGstin: expense.supplierGstin || null,
      partyName: expense.supplierName || 'Supplier',
      ...taxSplit(
        input.companyStateCode,
        expense.placeOfSupply || input.companyStateCode,
        expense.gstAmount,
      ),
      taxableAmount: expense.taxableAmount,
      totalGstAmount: expense.gstAmount,
      totalAmount: expense.amount,
      invoiceNumber: expense.billNumber,
      rateLines: [
        {
          gstRate: expense.gstRate,
          taxableAmount: expense.taxableAmount,
          gstAmount: expense.gstAmount,
        },
      ],
    }))

  return [...salesDocs, ...purchaseDocs, ...noteDocs, ...expenseDocs]
}
