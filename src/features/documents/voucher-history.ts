import Decimal from 'decimal.js'

import type { PaymentVoucherRecord } from '#/features/payments/payment-voucher-service.ts'
import type { CreditDebitNoteRecord } from '#/features/returns/credit-debit-note-service.ts'

export type VoucherHistoryEntry = {
  id: string
  kind: 'created' | 'payment' | 'return'
  date: string
  amount: string
  /** Receipt, payment or note number; null for the document itself. */
  number: string | null
  mode: PaymentVoucherRecord['mode'] | null
}

/** What happened to one bill: made, paid and returned, newest first. */
export function buildVoucherHistory(
  document: {
    id: string
    date: string
    totalAmount: string
    createdAt: Date
    paidInCash: boolean
  },
  payments: Array<PaymentVoucherRecord>,
  notes: Array<CreditDebitNoteRecord>,
): Array<VoucherHistoryEntry> {
  const created = {
    id: document.id,
    kind: 'created' as const,
    date: document.date,
    amount: document.totalAmount,
    number: null,
    mode: null,
    at: document.createdAt,
  }
  const later = [
    ...payments
      .filter((voucher) => voucher.status === 'posted')
      .map((voucher) => ({
        id: voucher.id,
        kind: 'payment' as const,
        date: voucher.voucherDate,
        amount: voucher.allocations
          .filter((entry) => entry.documentId === document.id)
          .reduce((sum, entry) => sum.plus(entry.amount), new Decimal(0))
          .toFixed(2),
        number: voucher.voucherNumber,
        mode: voucher.mode,
        at: voucher.createdAt,
      }))
      .filter((entry) => Number(entry.amount) > 0),
    ...notes.map((note) => ({
      id: note.id,
      kind: 'return' as const,
      date: note.noteDate,
      amount: note.totalAmount,
      number: note.noteNumber,
      mode: null,
      at: note.createdAt,
    })),
  ].sort(
    (left, right) =>
      right.date.localeCompare(left.date) ||
      right.at.getTime() - left.at.getTime(),
  )

  const cashSale = document.paidInCash
    ? [
        {
          ...created,
          id: `${document.id}-cash`,
          kind: 'payment' as const,
          mode: 'cash' as const,
        },
      ]
    : []

  return [...later, ...cashSale, created].map(({ at: _at, ...entry }) => entry)
}
