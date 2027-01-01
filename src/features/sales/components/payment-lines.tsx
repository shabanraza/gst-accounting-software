import { PlusIcon, Trash2Icon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { Input } from '#/components/ui/input.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import {
  SALE_PAYMENT_LABELS,
  SALE_PAYMENT_MODES,
  addPaymentDraft,
  newPaymentDraft,
  paymentDraftAmounts,
  typePaymentAmount,
} from '#/features/sales/sale-payments.ts'
import { isAmountTyping } from '#/lib/amount-schema.ts'
import { cn } from '#/lib/utils.ts'

import type {
  PaymentDraft,
  SalePaymentMode,
} from '#/features/sales/sale-payments.ts'

type PaymentLinesProps = {
  direction?: 'received' | 'paid'
  /** Prefix for field ids; the first amount is `${id}-0`. */
  id: string
  total: string
  drafts: Array<PaymentDraft>
  onChange: (drafts: Array<PaymentDraft>) => void
  error?: string | null
  /** Ask for the UPI, card or bank reference as well. */
  withReference?: boolean
  size?: 'default' | 'lg'
  onEnter?: () => void
}

/** Money received for one bill, split over as many ways of paying as needed. */
export function PaymentLines({
  direction = 'received',
  id,
  total,
  drafts,
  onChange,
  error,
  withReference = false,
  size = 'default',
  onEnter,
}: PaymentLinesProps) {
  const amounts = paymentDraftAmounts(total, drafts)
  const large = size === 'lg' ? 'h-9 text-sm' : undefined
  const patch = (key: string, next: Partial<PaymentDraft>) =>
    onChange(
      drafts.map((draft) =>
        draft.key === key ? { ...draft, ...next } : draft,
      ),
    )

  function remove(key: string) {
    const left = drafts.filter((draft) => draft.key !== key)
    onChange(left.length > 0 ? left : [newPaymentDraft('cash', '')])
  }

  return (
    <div className="flex flex-col gap-2">
      {drafts.map((draft, index) => (
        <div className="flex flex-col gap-1.5" key={draft.key}>
          <div className="flex items-center gap-2">
            <Select
              onValueChange={(mode) =>
                patch(draft.key, {
                  mode: mode as SalePaymentMode,
                  accountId: undefined,
                })
              }
              value={draft.mode}
            >
              <SelectTrigger
                aria-label="Payment type"
                className={cn(
                  'w-32 shrink-0',
                  large && 'data-[size=default]:h-9',
                )}
              >
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {SALE_PAYMENT_MODES.map((mode) => (
                    <SelectItem key={mode} value={mode}>
                      {SALE_PAYMENT_LABELS[mode]}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
            <Input
              aria-describedby={error ? `${id}-error` : undefined}
              aria-invalid={error ? true : undefined}
              aria-label={`${SALE_PAYMENT_LABELS[draft.mode]} ${direction}`}
              className={cn('min-w-0 flex-1 text-right tabular-nums', large)}
              id={`${id}-${index}`}
              inputMode="decimal"
              onChange={(event) => {
                if (isAmountTyping(event.target.value)) {
                  onChange(
                    typePaymentAmount(drafts, draft.key, event.target.value),
                  )
                }
              }}
              onFocus={(event) => event.target.select()}
              onKeyDown={(event) => {
                if (event.key !== 'Enter' || !onEnter) return
                event.preventDefault()
                onEnter()
              }}
              placeholder="0.00"
              value={amounts[index]}
            />
            {drafts.length > 1 ? (
              <Button
                aria-label={`Remove ${SALE_PAYMENT_LABELS[draft.mode]} payment`}
                onClick={() => remove(draft.key)}
                size="icon"
                type="button"
                variant="ghost"
              >
                <Trash2Icon />
              </Button>
            ) : null}
          </div>
          {withReference && draft.mode !== 'cash' ? (
            <Input
              aria-label={`${SALE_PAYMENT_LABELS[draft.mode]} reference no.`}
              maxLength={80}
              onChange={(event) =>
                patch(draft.key, { reference: event.target.value })
              }
              placeholder="Reference no. (optional)"
              value={draft.reference ?? ''}
            />
          ) : null}
        </div>
      ))}
      {error ? (
        <p className="text-xs text-destructive" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : null}
      {drafts.length < SALE_PAYMENT_MODES.length ? (
        <Button
          className="self-start"
          onClick={() => {
            onChange(addPaymentDraft(drafts))
            requestAnimationFrame(() =>
              document.getElementById(`${id}-${drafts.length}`)?.focus(),
            )
          }}
          type="button"
          variant="ghost"
        >
          <PlusIcon data-icon="inline-start" />
          Add payment type
        </Button>
      ) : null}
    </div>
  )
}
