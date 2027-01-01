import * as React from 'react'
import { SmartphoneIcon, Trash2Icon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { Input } from '#/components/ui/input.tsx'
import { formatInr } from '#/lib/format-inr.ts'
import { isAmountTyping } from '#/lib/amount-schema.ts'
import { LineUnitSelect } from '#/features/inventory/components/line-unit-select.tsx'
import { cn } from '#/lib/utils.ts'

import type {
  ComputedVoucherLine,
  VoucherLineDraft,
} from '#/features/accounting/voucher-math.ts'
import type { CounterProblem } from '#/features/sales/counter-bill.ts'

export type CartField = 'quantity' | 'rate' | 'discountPercent'

type CounterCartProps = {
  lines: Array<ComputedVoucherLine>
  selectedKey: string | null
  onSelect: (key: string) => void
  onPatch: (key: string, patch: Partial<VoucherLineDraft>) => void
  onRemove: (key: string) => void
  onChooseImeis: (key: string) => void
  tracksImei: (itemId: string) => boolean
  showsGst: boolean
  /** Stock on hand; null for an item without stock. */
  stockOf: (itemId: string) => number | null
  problem: CounterProblem | null
  /** Back to the scan box. */
  onDone: () => void
  /** A code was scanned into a number cell; `restore` puts the number back. */
  onScanned: (
    code: string,
    key: string,
    restore: Partial<VoucherLineDraft>,
  ) => void
}

export const cartCellId = (key: string, field: CartField) =>
  `counter-${field}-${key}`

const problemAt: Partial<Record<CounterProblem['at'], CartField>> = {
  quantity: 'quantity',
  rate: 'rate',
  discount: 'discountPercent',
}

/** A scanner types this many digits or more; nobody bills such a number. */
const SCANNED = /^\d{12,}$/

function CartNumber({
  line,
  field,
  label,
  invalid,
  onPatch,
  onDone,
  onScanned,
}: {
  line: ComputedVoucherLine
  field: CartField
  label: string
  invalid: boolean
  onPatch: CounterCartProps['onPatch']
  onDone: CounterCartProps['onDone']
  onScanned: CounterCartProps['onScanned']
}) {
  const before = React.useRef(line[field])
  return (
    <label className="flex min-w-0 flex-col gap-1 md:block">
      <span className="text-xs text-muted-foreground md:sr-only">{label}</span>
      <Input
        aria-invalid={invalid || undefined}
        aria-label={`${label}, ${line.itemName}`}
        className="w-full text-right tabular-nums md:h-8"
        id={cartCellId(line.key, field)}
        inputMode="decimal"
        onChange={(event) => {
          if (isAmountTyping(event.target.value)) {
            onPatch(line.key, { [field]: event.target.value })
          }
        }}
        onFocus={(event) => {
          before.current = line[field]
          event.target.select()
        }}
        onKeyDown={(event) => {
          if (event.key !== 'Enter' && event.key !== 'Escape') return
          event.preventDefault()
          const restore = { [field]: before.current }
          if (event.key === 'Enter' && SCANNED.test(line[field])) {
            onScanned(line[field], line.key, restore)
            return
          }
          if (event.key === 'Escape') onPatch(line.key, restore)
          onDone()
        }}
        value={line[field]}
      />
    </label>
  )
}

const columns =
  'md:grid-cols-[1.5rem_minmax(0,1fr)_4.5rem_6rem_4rem_7rem_1.5rem]'

/** The items on a counter bill: a table on a wide screen, cards on a phone. */
export function CounterCart({
  lines,
  selectedKey,
  onSelect,
  onPatch,
  onRemove,
  onChooseImeis,
  tracksImei,
  showsGst,
  stockOf,
  problem,
  onDone,
  onScanned,
}: CounterCartProps) {
  const short = (line: ComputedVoucherLine) => {
    const stock = stockOf(line.itemId)
    return (
      stock !== null &&
      Number(line.quantity) * Number(line.unitFactor || '1') > stock
    )
  }
  // A line just scanned may be past the end of a long bill.
  const list = React.useRef<HTMLUListElement>(null)
  React.useEffect(() => {
    list.current
      ?.querySelector('[data-selected]')
      ?.scrollIntoView({ block: 'nearest' })
  }, [selectedKey])
  return (
    <div className="flex flex-col" data-ui="data">
      <div
        className={cn(
          'sticky top-0 z-10 hidden border-b bg-card px-3 py-2 text-xs font-medium text-muted-foreground md:grid md:items-center md:gap-2',
          columns,
        )}
      >
        <span>#</span>
        <span>Item</span>
        <span className="text-right">Qty</span>
        <span className="text-right">Rate</span>
        <span className="text-right">Disc %</span>
        <span className="text-right">Amount</span>
        <span />
      </div>
      <ul className="flex flex-col divide-y" ref={list}>
        {lines.map((line, index) => {
          const byImei = tracksImei(line.itemId)
          const wrong = problem?.lineKey === line.key ? problem.at : null
          const cell = (field: CartField, label: string) => (
            <CartNumber
              field={field}
              invalid={wrong !== null && problemAt[wrong] === field}
              label={label}
              line={line}
              onDone={onDone}
              onScanned={onScanned}
              onPatch={onPatch}
            />
          )
          return (
            <li
              className={cn(
                'grid scroll-mt-9 grid-cols-3 items-center gap-2 px-3 py-2.5 text-sm md:py-1.5',
                columns,
                selectedKey === line.key && 'bg-accent/60',
              )}
              data-selected={selectedKey === line.key || undefined}
              key={line.key}
              onClick={() => onSelect(line.key)}
              onFocusCapture={() => onSelect(line.key)}
            >
              <span className="hidden text-muted-foreground tabular-nums md:block">
                {index + 1}
              </span>
              <div className="col-span-2 flex min-w-0 flex-col md:col-span-1">
                <span className="truncate font-medium">{line.itemName}</span>
                {byImei ? (
                  <button
                    className={cn(
                      'flex min-w-0 items-center gap-1 self-start text-left text-xs text-primary hover:underline',
                      wrong === 'imei' && 'text-destructive',
                    )}
                    onClick={() => onChooseImeis(line.key)}
                    type="button"
                  >
                    <SmartphoneIcon className="size-3 shrink-0" />
                    <span className="truncate">
                      {line.imeis?.length
                        ? line.imeis.map((unit) => unit.imei1).join(', ')
                        : 'Choose IMEI'}
                    </span>
                  </button>
                ) : (
                  <div className="truncate text-xs text-muted-foreground tabular-nums">
                    <LineUnitSelect
                      line={line}
                      onChange={(patch) => onPatch(line.key, patch)}
                      row={index}
                    />
                    {showsGst ? ` · GST ${Number(line.gstRate)}%` : ''}
                    {short(line) ? (
                      <span className="text-destructive">
                        {` · ${stockOf(line.itemId)} in stock`}
                      </span>
                    ) : null}
                  </div>
                )}
              </div>
              <span className="text-right font-medium tabular-nums md:hidden">
                {formatInr(line.lineTotal)}
              </span>
              {byImei ? (
                <button
                  aria-label={`Quantity ${line.quantity}, ${line.itemName}`}
                  className="flex flex-col gap-1 md:block"
                  id={cartCellId(line.key, 'quantity')}
                  onClick={() => onChooseImeis(line.key)}
                  type="button"
                >
                  <span className="text-left text-xs text-muted-foreground md:hidden">
                    Qty
                  </span>
                  <span className="block w-full px-2 text-right tabular-nums max-md:py-1">
                    {Number(line.quantity)}
                  </span>
                </button>
              ) : (
                cell('quantity', 'Qty')
              )}
              {cell('rate', 'Rate')}
              {cell('discountPercent', 'Disc %')}
              <span className="hidden text-right font-medium tabular-nums md:block">
                {formatInr(line.lineTotal)}
              </span>
              <Button
                aria-label={`Remove ${line.itemName}`}
                className="hidden md:inline-flex"
                onClick={(event) => {
                  event.stopPropagation()
                  onRemove(line.key)
                }}
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <Trash2Icon />
              </Button>
              <Button
                className="col-span-3 justify-self-end text-muted-foreground md:hidden"
                onClick={(event) => {
                  event.stopPropagation()
                  onRemove(line.key)
                }}
                size="sm"
                type="button"
                variant="ghost"
              >
                <Trash2Icon data-icon="inline-start" />
                Remove
              </Button>
            </li>
          )
        })}
      </ul>
    </div>
  )
}
