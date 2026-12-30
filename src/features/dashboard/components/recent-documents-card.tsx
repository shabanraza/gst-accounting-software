import { Link } from '@tanstack/react-router'
import { skipToken, useQuery } from '@tanstack/react-query'

import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { invoiceStatusBadgeIntent } from '#/lib/badge-intent.ts'
import { formatShortDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

const SHOWN = 6

/** The last sales and purchases entered; a row opens the bill. */
export function RecentDocumentsCard() {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const input = companyId && isReady ? { companyId, limit: SHOWN } : skipToken
  const salesQuery = useQuery(trpc.sales.list.queryOptions(input))
  const purchasesQuery = useQuery(trpc.purchases.list.queryOptions(input))
  const partiesQuery = useQuery(
    trpc.parties.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const partyName = (id: string) =>
    partiesQuery.data?.find((party) => party.id === id)?.name

  const documents = [
    ...(salesQuery.data ?? []).map((row) => ({
      id: row.id,
      kind: 'Sale',
      to: '/app/sales' as const,
      number: row.invoiceNumber,
      date: row.invoiceDate,
      party: partyName(row.customerId) ?? '',
      row,
    })),
    ...(purchasesQuery.data ?? []).map((row) => ({
      id: row.id,
      kind: 'Purchase',
      to: '/app/purchases' as const,
      number: row.supplierBillNumber,
      date: row.billDate,
      party: partyName(row.supplierId) ?? '',
      row,
    })),
  ]
    .sort(
      (left, right) =>
        right.row.createdAt.getTime() - left.row.createdAt.getTime(),
    )
    .slice(0, SHOWN)

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Recent bills</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col text-sm">
        {salesQuery.isPending || purchasesQuery.isPending ? (
          <Skeleton className="h-40 w-full" />
        ) : salesQuery.isError || purchasesQuery.isError ? (
          <Button
            onClick={() => {
              void salesQuery.refetch()
              void purchasesQuery.refetch()
            }}
            type="button"
            variant="outline"
          >
            Could not load. Try again
          </Button>
        ) : documents.length === 0 ? (
          <span className="py-4 text-center text-muted-foreground">
            No bills yet
          </span>
        ) : (
          documents.map(({ id, kind, to, number, date, party, row }) => (
            <Link
              className="-mx-2 flex min-w-0 items-center gap-3 rounded-md px-2 py-1.5 hover:bg-muted/50"
              key={id}
              search={{ view: id }}
              to={to}
            >
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-medium">{party || number}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {kind} {number} · {formatShortDate(date)}
                </span>
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5">
                <span className="font-medium tabular-nums">
                  {formatInr(row.totalAmount)}
                </span>
                {row.status === 'cancelled' || row.paymentStatus !== 'Paid' ? (
                  <Badge
                    variant={invoiceStatusBadgeIntent({
                      cancelled: row.status === 'cancelled',
                      paymentStatus: row.paymentStatus,
                    })}
                  >
                    {row.status === 'cancelled'
                      ? 'Cancelled'
                      : row.paymentStatus === 'Pending'
                        ? 'Unpaid'
                        : row.paymentStatus}
                  </Badge>
                ) : null}
              </span>
            </Link>
          ))
        )}
      </CardContent>
    </Card>
  )
}
