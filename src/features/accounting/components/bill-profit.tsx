import { billProfit } from '#/features/accounting/bill-profit.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { ComputedVoucherLine } from '#/features/accounting/voucher-math.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

/** The profit on a sales bill, for the seller only: it is never printed. */
export function BillProfit({
  lines,
  billDiscount,
  items,
  stock,
}: {
  lines: Array<ComputedVoucherLine>
  billDiscount: string
  items: Array<ItemRecord>
  stock: Array<{ itemId: string; quantity: string; avgRate: string }>
}) {
  const purchaseRates = new Map(
    items.map((item) => [item.id, item.purchaseRate]),
  )
  const averages = new Map(
    stock
      .filter((row) => Number(row.quantity) > 0)
      .map((row) => [row.itemId, row.avgRate]),
  )
  const { profit, marginPercent } = billProfit(
    lines.filter((line) => line.itemId),
    billDiscount,
    (itemId) => averages.get(itemId) ?? purchaseRates.get(itemId),
  )
  return (
    <div className="flex items-baseline justify-between gap-3 print:hidden">
      <span className="text-muted-foreground">Profit before GST</span>
      <span
        className={cn(
          'font-medium tabular-nums',
          Number(profit) < 0 ? 'text-destructive' : 'text-money-in',
        )}
      >
        {formatInr(profit)}
        {marginPercent === null ? '' : ` (${marginPercent}%)`}
      </span>
    </div>
  )
}
