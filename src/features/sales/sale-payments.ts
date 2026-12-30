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

/** A payment line on a form. A `null` amount means "whatever is left to pay". */
export type PaymentDraft = {
  key: string
  mode: SalePaymentMode
  amount: string | null
  reference?: string
  accountId?: string
}

export function newPaymentDraft(
  mode: SalePaymentMode = 'cash',
  amount: string | null = null,
): PaymentDraft {
  return { key: crypto.randomUUID(), mode, amount }
}

/** The lines to edit for the payments already taken with a bill. */
export function paymentDraftsFrom(
  payments: ReadonlyArray<SalePaymentRecord> | null | undefined,
): Array<PaymentDraft> {
  const taken = activeSalePayments(payments).map((payment) => ({
    ...newPaymentDraft(payment.mode, payment.amount),
    reference: payment.reference,
    accountId: payment.accountId,
  }))
  return taken.length > 0 ? taken : [newPaymentDraft('cash', '')]
}

function typedAmount(value: string | null) {
  return value && /^(\d+(\.\d*)?|\.\d+)$/.test(value.trim())
    ? new Decimal(value.trim())
    : new Decimal(0)
}

/** The amount each line stands for; the first `null` line takes the rest. */
export function paymentDraftAmounts(
  total: string,
  drafts: ReadonlyArray<PaymentDraft>,
): Array<string> {
  const typed = drafts.reduce(
    (sum, draft) => sum.plus(typedAmount(draft.amount)),
    new Decimal(0),
  )
  const rest = Decimal.max(new Decimal(total).minus(typed), 0).toFixed(2)
  const automatic = drafts.findIndex((draft) => draft.amount === null)
  return drafts.map((draft, index) =>
    index === automatic ? rest : (draft.amount ?? ''),
  )
}

export function paymentDraftInputs(
  total: string,
  drafts: ReadonlyArray<PaymentDraft>,
): Array<SalePaymentInput> {
  const amounts = paymentDraftAmounts(total, drafts)
  return drafts
    .map((draft, index) => ({
      mode: draft.mode,
      amount: typedAmount(amounts[index]).toFixed(2),
      reference: draft.reference?.trim() || undefined,
      accountId: draft.accountId,
    }))
    .filter((payment) => new Decimal(payment.amount).gt(0))
}

/** Received, due and change for the lines as they stand, or why they are wrong. */
export function settlePaymentDrafts(
  total: string,
  drafts: ReadonlyArray<PaymentDraft>,
): Omit<ResolvedSalePayments, 'applied'> & { error: string | null } {
  try {
    const { received, due, change } = resolveSalePayments(
      total,
      paymentDraftInputs(total, drafts),
    )
    return { received, due, change, error: null }
  } catch (error) {
    if (!(error instanceof SalePaymentError)) throw error
    return {
      received: '0.00',
      due: '0.00',
      change: '0.00',
      error: error.message,
    }
  }
}

/** Adds a line for a way of paying not used yet, ready to be typed into. */
export function addPaymentDraft(
  drafts: ReadonlyArray<PaymentDraft>,
): Array<PaymentDraft> {
  const unused =
    SALE_PAYMENT_MODES.find(
      (mode) => !drafts.some((draft) => draft.mode === mode),
    ) ?? 'bank'
  return [...drafts, newPaymentDraft(unused, '')]
}

/**
 * Types an amount into one line. When that line held the rest of the bill, the
 * next line still blank takes the rest over, so a split adds up by itself.
 */
export function typePaymentAmount(
  drafts: ReadonlyArray<PaymentDraft>,
  key: string,
  amount: string,
): Array<PaymentDraft> {
  const wasAutomatic = drafts.some(
    (draft) => draft.key === key && draft.amount === null,
  )
  const heir = wasAutomatic
    ? drafts.find((draft) => draft.key !== key && draft.amount === '')?.key
    : undefined
  return drafts.map((draft) => {
    if (draft.key === key) return { ...draft, amount }
    return draft.key === heir ? { ...draft, amount: null } : draft
  })
}

/** The notes a customer is likely to hand over for this amount. */
export function quickCashAmounts(due: string): Array<string> {
  const amount = new Decimal(due)
  if (amount.lte(0)) return []
  const rounded = [10, 50, 100, 500, 1000].map((note) =>
    amount.div(note).ceil().mul(note),
  )
  return [
    ...new Set(
      rounded
        .filter((value) => value.gt(amount))
        .map((value) => value.toFixed(0)),
    ),
  ].slice(0, 3)
}
