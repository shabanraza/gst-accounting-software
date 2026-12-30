import type * as React from 'react'

import { formatInr } from '#/lib/format-inr.ts'

export type TotalRow = { label: string; amount: string; less?: boolean }

/** The figures of a bill, ending in what is to be paid. */
export function VoucherTotals({
  quantity,
  rows,
  grandTotal,
  children,
  footer,
}: {
  quantity: string
  rows: Array<TotalRow>
  grandTotal: string
  /** The discount and round off fields. */
  children: React.ReactNode
  /** Payment taken with the bill, under the total. */
  footer?: React.ReactNode
}) {
  return (
    <section
      aria-label="Bill total"
      className="flex flex-col gap-2.5 rounded-lg bg-card p-4 text-sm shadow-(--elevation-1)"
    >
      <dl className="flex flex-col gap-2">
        <div className="flex items-center justify-between gap-3">
          <dt className="text-muted-foreground">Total quantity</dt>
          <dd className="tabular-nums">{quantity}</dd>
        </div>
        {rows.map(({ label, amount, less }) => (
          <div className="flex items-center justify-between gap-3" key={label}>
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="tabular-nums">
              {less ? '−' : ''}
              {formatInr(amount)}
            </dd>
          </div>
        ))}
      </dl>
      {children}
      <div className="flex items-baseline justify-between gap-3 border-t pt-3">
        <span className="text-base font-medium">Total</span>
        <span className="text-xl font-semibold tabular-nums">
          {formatInr(grandTotal)}
        </span>
      </div>
      {footer}
    </section>
  )
}
