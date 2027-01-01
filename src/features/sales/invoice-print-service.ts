import { billLineText } from '#/features/documents/bill-line-extras.ts'
import { printedParty } from '#/features/documents/voucher-print-mappers.ts'
import { buildUpiUri } from '#/features/documents/upi-payment.ts'
import { buildVoucherPrintDocument } from '#/features/documents/voucher-print-builder.ts'
import {
  SALE_PAYMENT_LABELS,
  activeSalePayments,
  salePaymentSummary,
} from '#/features/sales/sale-payments.ts'

import type { ItemRecord } from '#/features/inventory/item-service.ts'
import type { VoucherPrintDocument } from '#/features/documents/voucher-print-types.ts'
import type { SalesInvoiceRecord } from '#/features/sales/sales-invoice-service.ts'

export function buildInvoicePrintDocument(input: {
  invoice: SalesInvoiceRecord
  company: VoucherPrintDocument['company']
  customer: VoucherPrintDocument['party']
  itemById: Map<string, ItemRecord>
}): VoucherPrintDocument {
  const { invoice } = input
  // An unregistered supplier cannot collect GST, so it issues a bill of
  // supply rather than a tax invoice.
  const isBillOfSupply = !input.company.gstin?.trim()
  const upiUri =
    invoice.status === 'cancelled'
      ? null
      : buildUpiUri({
          vpa: input.company.upiId ?? '',
          payeeName: input.company.tradeName || input.company.legalName,
          amount: invoice.outstandingAmount,
          note: invoice.invoiceNumber,
        })

  return buildVoucherPrintDocument({
    kind: 'sales',
    cancelled: invoice.status === 'cancelled',
    title: isBillOfSupply ? 'Bill of Supply' : 'Tax Invoice',
    isBillOfSupply,
    documentNumber: invoice.invoiceNumber,
    documentDate: invoice.invoiceDate,
    dueDate: invoice.dueDate,
    poReference: invoice.poReference,
    transportMode: invoice.transportMode,
    vehicleNo: invoice.vehicleNo,
    lrNumber: invoice.lrNumber,
    challanRef: invoice.challanRef,
    paymentMode: invoice.paymentMode,
    paymentSummary: salePaymentSummary(invoice),
    payments:
      invoice.paymentMode === 'cash'
        ? [{ label: SALE_PAYMENT_LABELS.cash, amount: invoice.totalAmount }]
        : activeSalePayments(invoice.payments).map((payment) => ({
            label: SALE_PAYMENT_LABELS[payment.mode],
            amount: payment.amount,
          })),
    narration: invoice.narration,
    company: invoice.terms
      ? { ...input.company, invoiceTerms: invoice.terms }
      : input.company,
    party: printedParty(input.customer, invoice),
    partyLabel: 'Billed to',
    placeOfSupplyCode: invoice.placeOfSupply || input.customer.stateCode,
    reverseCharge: invoice.reverseCharge,
    rawLines: invoice.lines.map((line) => ({
      description: billLineText(line),
      hsnCode: input.itemById.get(line.itemId)?.hsnCode ?? '',
      quantity: line.quantity,
      unit: line.unit,
      rate: line.rate,
      discountAmount: line.discountAmount,
      taxableAmount: line.taxableAmount,
      gstRate: line.gstRate,
      gstAmount: line.gstAmount,
      lineTotal: line.lineTotal,
      imeis: line.imeis,
    })),
    freight: invoice.freight,
    packing: invoice.packing,
    roundOff: invoice.roundOff,
    billDiscount: invoice.billDiscount,
    taxableAmount: invoice.taxableAmount,
    totalGstAmount: invoice.totalGstAmount,
    totalAmount: invoice.totalAmount,
    withholding:
      Number(invoice.tcsAmount ?? 0) > 0
        ? {
            label: `TCS @ ${invoice.tcsRate}%`,
            amount: invoice.tcsAmount ?? '0.00',
            less: false,
          }
        : undefined,
    outstandingAmount: invoice.outstandingAmount,
    upiUri: upiUri ?? undefined,
  })
}
