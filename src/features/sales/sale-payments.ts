import Decimal from 'decimal.js'

import { DomainError } from '#/lib/domain-error.ts'

/** Ways a customer can pay while the bill is made. */
export const SALE_PAYMENT_MODES = ['cash', 'upi', 'card', 'bank'] as const
export type SalePaymentMode = (typeof SALE_PAYMENT_MODES)[number]

export const SALE_PAYMENT_LABELS: Record<SalePaymentMode, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  bank: 'Bank transfer',
}

export type SalePaymentInput = {
  mode: SalePaymentMode
  amount: string
  reference?: string
  /** Cash or bank ledger the money goes to; the system one when left out. */
  accountId?: string
}

/** A payment taken with the invoice, and the receipt voucher holding it. */
export type SalePaymentRecord = SalePaymentInput & {
  voucherId: string
  voucherNumber: string
  /** The receipt was cancelled, so the money is no longer counted. */
  cancelled?: boolean
}

export class SalePaymentError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'SalePaymentError'
  }
}

export type ResolvedSalePayments = {
  /** What is posted, in the order it was entered. */
  applied: Array<SalePaymentInput>
  received: string
  due: string
  /** Cash handed back to the customer. It is never posted. */
  change: string
}

const amountPattern = /^\d+(\.\d{1,2})?$/

/**
 * Fits the money handed over to the bill. Cash above what is due goes back to
 * the customer as change; a UPI, card or bank payment cannot be more than the
 * bill, because that money has really moved.
 */
export function resolveSalePayments(
  total: string,
  payments: ReadonlyArray<SalePaymentInput>,
): ResolvedSalePayments {
  const bill = Decimal.max(new Decimal(total), 0)
  const amounts = payments.map((payment) => {
    if (!amountPattern.test(payment.amount.trim())) {
      throw new SalePaymentError(
        `Enter a valid ${SALE_PAYMENT_LABELS[payment.mode]} amount`,
      )
    }
    return new Decimal(payment.amount.trim())
  })
  const nonCash = payments.reduce(
    (sum, payment, index) =>
      payment.mode === 'cash' ? sum : sum.plus(amounts[index]),
    new Decimal(0),
  )
  if (nonCash.gt(bill)) {
    throw new SalePaymentError(
      'The UPI, card or bank amount is more than the bill total',
    )
  }

  let cashNeeded = bill.minus(nonCash)
  let change = new Decimal(0)
  const applied: Array<SalePaymentInput> = []
  payments.forEach((payment, index) => {
    let amount = amounts[index]
    if (payment.mode === 'cash') {
      const kept = Decimal.min(amount, cashNeeded)
      change = change.plus(amount.minus(kept))
      cashNeeded = cashNeeded.minus(kept)
      amount = kept
    }
    if (amount.gt(0)) applied.push({ ...payment, amount: amount.toFixed(2) })
  })

  return {
    applied,
    received: bill.minus(cashNeeded).toFixed(2),
    due: cashNeeded.toFixed(2),
    change: change.toFixed(2),
  }
}

/** Payments taken with the sale that still count. */
export function activeSalePayments(
  payments: ReadonlyArray<SalePaymentRecord> | null | undefined,
) {
  return (payments ?? []).filter((payment) => !payment.cancelled)
}

export function sumSalePayments(payments: ReadonlyArray<{ amount: string }>) {
  return payments.reduce(
    (sum, payment) => sum.plus(payment.amount),
    new Decimal(0),
  )
}

/**
 * Money other than what was taken with the bill has been set against it: a
 * later receipt or a return. Such an invoice cannot be edited or cancelled.
 */
export function hasLaterSettlement(invoice: {
  paymentMode: 'cash' | 'credit'
  totalAmount: string
  outstandingAmount: string
  payments?: ReadonlyArray<SalePaymentRecord> | null
}) {
  if (invoice.paymentMode === 'cash') return false
  return !sumSalePayments(activeSalePayments(invoice.payments))
    .plus(invoice.outstandingAmount)
    .eq(invoice.totalAmount)
}

/** How the customer paid, in words for the bill: "Cash + UPI", "Credit". */
export function salePaymentSummary(invoice: {
  paymentMode: 'cash' | 'credit'
  outstandingAmount: string
  payments?: ReadonlyArray<SalePaymentRecord> | null
}) {
  if (invoice.paymentMode === 'cash') return 'Cash'
  const modes = [
    ...new Set(
      activeSalePayments(invoice.payments).map(
        (payment) => SALE_PAYMENT_LABELS[payment.mode],
      ),
    ),
  ]
  if (modes.length === 0) return 'Credit'
  if (new Decimal(invoice.outstandingAmount).gt(0)) modes.push('Credit')
  return modes.join(' + ')
}
