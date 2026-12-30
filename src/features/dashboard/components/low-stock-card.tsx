import { Link } from '@tanstack/react-router'
import { skipToken, useQuery } from '@tanstack/react-query'

import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { cn } from '#/lib/utils.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

const SHOWN = 5

/** Items at or under their reorder level, emptiest first. */
export function LowStockCard() {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const stockQuery = useQuery(
    trpc.inventory.listStockBalances.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const low = (stockQuery.data ?? [])
    .filter((row) => row.tracksInventory && row.isLow)
    .sort((left, right) => Number(left.quantity) - Number(right.quantity))

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Low stock</CardTitle>
        <CardAction>
          <Button asChild size="sm" variant="outline">
            <Link to="/app/purchase-orders">Order</Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent className="flex flex-col text-sm">
        {stockQuery.isPending ? (
          <Skeleton className="h-20 w-full" />
        ) : stockQuery.isError ? (
          <Button
            onClick={() => void stockQuery.refetch()}
            type="button"
            variant="outline"
          >
            Could not load. Try again
          </Button>
        ) : low.length === 0 ? (
          <span className="py-4 text-center text-muted-foreground">
            No item is running low
          </span>
        ) : (
          low.slice(0, SHOWN).map((row) => (
            <Link
              className="-mx-2 flex min-w-0 items-center justify-between gap-3 rounded-md px-2 py-1.5 hover:bg-muted/50"
              key={row.itemId}
              search={{ item: row.itemId }}
              to="/app/inventory"
            >
              <span className="truncate">{row.itemName}</span>
              <span
                className={cn(
                  'shrink-0 font-medium tabular-nums',
                  Number(row.quantity) <= 0
                    ? 'text-destructive'
                    : 'text-inventory',
                )}
              >
                {row.quantity} {row.unit}
              </span>
            </Link>
          ))
        )}
        {low.length > SHOWN ? (
          <Link
            className="pt-2 text-xs font-medium text-primary underline-offset-4 hover:underline"
            to="/app/inventory"
          >
            {low.length - SHOWN} more
          </Link>
        ) : null}
      </CardContent>
    </Card>
  )
}
