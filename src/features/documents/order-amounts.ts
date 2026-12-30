import Decimal from 'decimal.js'

import { calculateGst } from '#/features/gst/gst-calculator.ts'

export type OrderAmountLine = {
  quantity: string
  /** Before GST. */
  rate: string
  discountPercent?: string
  /** Blank on papers made before GST was part of them. */
  gstRate?: string
}

function decimal(value: string | undefined) {
  const text = value?.trim() ?? ''
  return /^\d*\.?\d+$/.test(text) ? new Decimal(text) : new Decimal(0)
}

/** What a quotation or order comes to, line by line and in total. */
export function orderAmounts(lines: Array<OrderAmountLine>) {
  let taxable = new Decimal(0)
  let gst = new Decimal(0)
  const priced = lines.map((line) => {
    const gross = decimal(line.quantity).mul(decimal(line.rate))
    const discount = gross.mul(decimal(line.discountPercent)).div(100)
    const amounts = calculateGst({
      taxableAmount: Decimal.max(gross.minus(discount), 0).toFixed(2),
      gstRate: decimal(line.gstRate).toString(),
      companyStateCode: '',
      partyStateCode: '',
    })
    taxable = taxable.plus(amounts.taxableAmount)
    gst = gst.plus(amounts.totalGstAmount)
    return {
      discountAmount: discount.toFixed(2),
      taxableAmount: amounts.taxableAmount,
      gstAmount: amounts.totalGstAmount,
      lineTotal: amounts.totalAmount,
    }
  })
  return {
    lines: priced,
    taxableAmount: taxable.toFixed(2),
    gstAmount: gst.toFixed(2),
    totalAmount: taxable.plus(gst).toFixed(2),
  }
}
