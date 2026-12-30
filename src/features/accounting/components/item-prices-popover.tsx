import * as React from 'react'
import { useQuery } from '@tanstack/react-query'

import { Button } from '#/components/ui/button.tsx'
import {
  Popover,
  PopoverContent,
  PopoverTitle,
  PopoverTrigger,
} from '#/components/ui/popover.tsx'
import { Spinner } from '#/components/ui/spinner.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatShortDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { ItemPriceRecord } from '#/features/accounting/item-price-history.ts'

type ItemPricesPopoverProps = {
  companyId: string
  itemId: string
  kind: 'sales' | 'purchases'
  partyId: string
  /** The unit being billed; a price of another unit can't be reused. */
  unit: string
  onPick: (price: ItemPriceRecord) => void
}

/** The last prices of an item; picking one puts it on the line. */
export function ItemPricesPopover({
  companyId,
  itemId,
  kind,
  partyId,
  unit,
  onPick,
}: ItemPricesPopoverProps) {
  const trpc = useTRPC()
  const [open, setOpen] = React.useState(false)
  const input = { companyId, itemId, partyId: partyId || undefined }
  const sales = useQuery({
    ...trpc.sales.itemPrices.queryOptions(input),
    enabled: open && kind === 'sales',
  })
  const purchases = useQuery({
    ...trpc.purchases.itemPrices.queryOptions(input),
    enabled: open && kind === 'purchases',
  })
  const { data, isError } = kind === 'sales' ? sales : purchases
  const groups = data
    ? [
        {
          label: kind === 'sales' ? 'This customer' : 'This supplier',
          prices: data.party,
        },
        {
          label: !partyId
            ? 'All parties'
            : kind === 'sales'
              ? 'Other customers'
              : 'Other suppliers',
          prices: data.others,
        },
      ].filter(({ prices }) => prices.length > 0)
    : []

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button className="w-fit px-2" size="xs" type="button" variant="link">
          Last prices
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-80 max-w-[calc(100vw-2rem)]">
        <PopoverTitle>
          {kind === 'sales' ? 'Last sale prices' : 'Last purchase prices'}
        </PopoverTitle>
        {isError ? (
          <p className="text-destructive">Could not load prices.</p>
        ) : !data ? (
          <Spinner />
        ) : groups.length === 0 ? (
          <p className="text-muted-foreground">No earlier prices.</p>
        ) : (
          groups.map(({ label, prices }) => (
            <div className="flex flex-col gap-1" key={label}>
              <p className="text-muted-foreground">{label}</p>
              {prices.map((price) => (
                <Button
                  className="h-auto w-full justify-between gap-3 px-2 py-1.5"
                  disabled={price.unit !== unit}
                  key={price.id}
                  onClick={() => {
                    onPick(price)
                    setOpen(false)
                  }}
                  type="button"
                  variant="ghost"
                >
                  <span className="flex min-w-0 flex-col items-start">
                    <span className="max-w-full truncate">
                      {price.partyName}
                    </span>
                    <span className="max-w-full truncate font-normal text-muted-foreground">
                      {formatShortDate(price.date)} · {price.number} ·{' '}
                      {price.quantity} {price.unit}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end tabular-nums">
                    {formatInr(price.rate)}
                    <span className="font-normal text-muted-foreground">
                      {[
                        price.taxMode === 'inclusive' ? 'with GST' : '',
                        Number(price.discountPercent) > 0
                          ? `${price.discountPercent}% off`
                          : '',
                      ]
                        .filter(Boolean)
                        .join(', ')}
                    </span>
                  </span>
                </Button>
              ))}
            </div>
          ))
        )}
      </PopoverContent>
    </Popover>
  )
}
