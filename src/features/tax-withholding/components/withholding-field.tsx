import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import { withholdingRateProblem } from '#/features/tax-withholding/withholding.ts'
import { formatInr } from '#/lib/format-inr.ts'

/** The TDS or TCS percent of a bill, beside what it comes to. */
export function WithholdingField({
  label,
  rate,
  amount,
  onRateChange,
}: {
  label: 'TDS' | 'TCS'
  rate: string
  amount: string
  onRateChange: (rate: string) => void
}) {
  const problem = withholdingRateProblem(rate)
  const id = 'withholding-rate'

  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <Label
          className="mr-auto text-xs font-normal text-muted-foreground"
          htmlFor={id}
        >
          {label} %
        </Label>
        <span className="tabular-nums">
          {label === 'TDS' ? '−' : ''}
          {formatInr(amount)}
        </span>
        <Input
          aria-describedby={problem ? `${id}-error` : undefined}
          aria-invalid={problem ? true : undefined}
          className="w-24 shrink-0 text-right tabular-nums"
          id={id}
          inputMode="decimal"
          onChange={(event) => {
            // Rates such as 0.075 need more places than money does.
            const next = event.target.value
            if (/^\d{0,2}(\.\d{0,4})?$/.test(next)) onRateChange(next)
          }}
          value={rate}
        />
      </div>
      {problem ? (
        <p className="text-xs text-destructive" id={`${id}-error`}>
          {problem}
        </p>
      ) : null}
    </div>
  )
}
