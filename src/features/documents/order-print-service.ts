import { billLineText } from '#/features/documents/bill-line-extras.ts'
import { orderAmounts } from '#/features/documents/order-amounts.ts'
import { buildVoucherPrintDocument } from '#/features/documents/voucher-print-builder.ts'
import type { OrderAmountLine } from '#/features/documents/order-amounts.ts'
import type { VoucherPrintDocument } from '#/features/documents/voucher-print-types.ts'

export type OrderPaperType =
  'quotation' | 'sales_order' | 'delivery_challan' | 'purchase_order'

const papers: Record<
  OrderPaperType,
  { title: string; numberLabel: string; dueLabel: string }
> = {
  quotation: {
    title: 'Quotation',
    numberLabel: 'Quotation no.',
    dueLabel: 'Valid until',
  },
  sales_order: {
    title: 'Sale Order',
    numberLabel: 'Order no.',
    dueLabel: 'Delivery date',
  },
  delivery_challan: {
    title: 'Delivery Challan',
    numberLabel: 'Challan no.',
    dueLabel: 'Delivery date',
  },
  purchase_order: {
    title: 'Purchase Order',
    numberLabel: 'Order no.',
    dueLabel: 'Delivery date',
  },
}

/** What the second date of the paper means, in the form and in print. */
export function orderDueLabel(type: OrderPaperType) {
  return papers[type].dueLabel
}

/** A quotation, order or challan as it prints. */
export function buildOrderPrintDocument(input: {
  type: OrderPaperType
  order: {
    number: string
    date: string
    dueDate?: string
    narration: string
    lines: Array<
      OrderAmountLine & {
        itemId: string
        description: string
        note?: string
        unit: string
      }
    >
  }
  company: VoucherPrintDocument['company']
  party: VoucherPrintDocument['party']
  hsnCode: (itemId: string) => string
}): VoucherPrintDocument {
  const { order, party } = input
  const { title, numberLabel, dueLabel } = papers[input.type]
  const buying = input.type === 'purchase_order'
  const amounts = orderAmounts(order.lines)
  return {
    ...buildVoucherPrintDocument({
      kind: buying ? 'purchase' : 'sales',
      title,
      isBillOfSupply: Number(amounts.gstAmount) === 0,
      copyLabel: '',
      documentNumber: order.number,
      documentDate: order.date,
      dueDate: order.dueDate,
      narration: order.narration,
      company: buying
        ? {
            ...input.company,
            bankName: undefined,
            bankAccountNumber: undefined,
            bankIfsc: undefined,
            upiId: undefined,
            invoiceTerms: 'Please mention the order number on your bill.',
          }
        : input.company,
      party,
      partyLabel: buying ? 'Supplier' : 'To',
      placeOfSupplyCode: buying ? input.company.stateCode : party.stateCode,
      reverseCharge: false,
      rawLines: order.lines.map((line, index) => ({
        description: billLineText(line),
        hsnCode: input.hsnCode(line.itemId),
        quantity: line.quantity,
        unit: line.unit,
        rate: line.rate,
        gstRate: line.gstRate || '0',
        ...amounts.lines[index],
      })),
      freight: '0.00',
      packing: '0.00',
      roundOff: '0.00',
      billDiscount: '0.00',
      taxableAmount: amounts.taxableAmount,
      totalGstAmount: amounts.gstAmount,
      totalAmount: amounts.totalAmount,
      outstandingAmount: '0.00',
    }),
    order: { numberLabel, dueLabel },
  }
}
