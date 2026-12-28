import type * as React from 'react'

import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import { ToggleGroup, ToggleGroupItem } from '#/components/ui/toggle-group.tsx'
import type { BillDiscountMode } from '#/features/accounting/voucher-math.ts'
import {
  AMOUNT_MESSAGE,
  isAmountTyping,
  isValidAmount,
} from '#/lib/amount-schema.ts'

type AmountFieldProps = {
  id: string
  label: string
  value: string
  onValueChange: (value: string) => void
  /** Shown beside the label, used by the bill discount to pick rupees or percent. */
  mode?: BillDiscountMode
  onModeChange?: (mode: BillDiscountMode) => void
  /** A control beside the label. */
  action?: React.ReactNode
}

/** A money field that only takes numbers and says so when what's there isn't one. */
export function AmountField({
  id,
  label,
  value,
  onValueChange,
  mode,
  onModeChange,
  action,
}: AmountFieldProps) {
  const invalid = !isValidAmount(value)
  const errorId = `${id}-error`

  function handleChange(next: string) {
    // "2%" in the discount box is read as 2 percent rather than refused.
    if (
      onModeChange &&
      next.endsWith('%') &&
      isAmountTyping(next.slice(0, -1))
    ) {
      onModeChange('percent')
      onValueChange(next.slice(0, -1))
      return
    }
    if (isAmountTyping(next)) onValueChange(next)
  }

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label
          className="text-xs font-normal text-muted-foreground"
          htmlFor={id}
        >
          {label}
        </Label>
        {mode && onModeChange ? (
          <ToggleGroup
            aria-label={`${label} type`}
            onValueChange={(next) => {
              if (next === 'amount' || next === 'percent') onModeChange(next)
            }}
            size="sm"
            spacing={0}
            type="single"
            value={mode}
            variant="outline"
          >
            <ToggleGroupItem aria-label="Rupees" value="amount">
              ₹
            </ToggleGroupItem>
            <ToggleGroupItem aria-label="Percent" value="percent">
              %
            </ToggleGroupItem>
          </ToggleGroup>
        ) : null}
        {action}
      </div>
      <Input
        aria-describedby={invalid ? errorId : undefined}
        aria-invalid={invalid || undefined}
        id={id}
        inputMode="decimal"
        onChange={(event) => handleChange(event.target.value)}
        value={value}
      />
      {invalid ? (
        <p className="text-xs text-destructive" id={errorId}>
          {AMOUNT_MESSAGE}
        </p>
      ) : null}
    </div>
  )
}
