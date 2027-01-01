import Decimal from 'decimal.js'

import { Button } from '#/components/ui/button.tsx'
import { PaymentLines } from '#/features/sales/components/payment-lines.tsx'
import {
  newPaymentDraft,
  settlePaymentDrafts,
} from '#/features/sales/sale-payments.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { PaymentDraft } from '#/features/sales/sale-payments.ts'

/** Money paid with a credit bill, and what is still owed. */
export function PaymentReceived({
  total,
  drafts,
  onChange,
  title = 'Payment received',
  fullLabel = 'Received in full',
}: {
  total: string
  drafts: Array<PaymentDraft>
  onChange: (drafts: Array<PaymentDraft>) => void
  /** A purchase shows money going out instead. */
  title?: string
  fullLabel?: string
}) {
  const settlement = settlePaymentDrafts(total, drafts)
  const nothingTyped = drafts.length === 1 && drafts[0].amount === ''
  return (
    <div className="flex flex-col gap-2 border-t pt-3">
      <div className="flex min-h-7 items-center justify-between gap-3">
        <span className="font-medium">{title}</span>
        {nothingTyped && new Decimal(total).gt(0) ? (
          <Button
            onClick={() =>
              onChange([
                { ...newPaymentDraft(drafts[0].mode), key: drafts[0].key },
              ])
            }
            type="button"
            variant="ghost"
          >
            {fullLabel}
          </Button>
        ) : null}
      </div>
      <PaymentLines
        direction={title === 'Payment received' ? 'received' : 'paid'}
        drafts={drafts}
        error={settlement.error}
        id="sales-payment"
        onChange={onChange}
        // Enter in an amount must not post the bill.
        onEnter={() => undefined}
        total={total}
        withReference
      />
      {settlement.error ? null : (
        <div className="flex items-center justify-between gap-3">
          <span className="text-muted-foreground">
            {settlement.change === '0.00' ? 'Balance due' : 'Change to return'}
          </span>
          <span className="font-medium tabular-nums">
            {formatInr(
              settlement.change === '0.00' ? settlement.due : settlement.change,
            )}
          </span>
        </div>
      )}
    </div>
  )
}
