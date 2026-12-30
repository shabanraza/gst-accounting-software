import { skipToken, useQuery } from '@tanstack/react-query'

import { Badge } from '#/components/ui/badge.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { MODE_LABELS } from '#/features/payments/components/payment-voucher-sheet.tsx'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

import type { VoucherHistoryEntry } from '#/features/documents/voucher-history.ts'

function entryLabel(entry: VoucherHistoryEntry, kind: 'sales' | 'purchase') {
  if (entry.kind === 'created') {
    return kind === 'sales' ? 'Sale made' : 'Bill added'
  }
  const what =
    entry.kind === 'return'
      ? 'Goods returned'
      : kind === 'sales'
        ? 'Payment received'
        : 'Payment made'
  const via = entry.mode ? ` by ${MODE_LABELS[entry.mode]}` : ''
  return `${what}${via}`
}

/** Payments and returns against one bill, newest first. */
export function VoucherHistoryList({
  kind,
  id,
  cancelled,
}: {
  kind: 'sales' | 'purchase'
  id: string
  cancelled: boolean
}) {
  const trpc = useTRPC()
  const { companyId } = useWorkspace()
  const historyQuery = useQuery(
    trpc.voucherHistory.get.queryOptions(
      companyId ? { companyId, kind, id } : skipToken,
    ),
  )

  return (
    <section aria-label="History" className="flex flex-col gap-2">
      <h3 className="text-sm font-medium">History</h3>
      {historyQuery.isLoading ? <Skeleton className="h-12 w-full" /> : null}
      {historyQuery.isError ? (
        <p className="text-sm text-muted-foreground">
          Could not load the history.
        </p>
      ) : null}
      <ul className="flex flex-col">
        {cancelled && historyQuery.data ? (
          <li className="flex items-center border-b py-2.5">
            <Badge variant="destructive">Cancelled</Badge>
          </li>
        ) : null}
        {(historyQuery.data ?? []).map((entry) => (
          <li
            className="flex items-start justify-between gap-3 border-b py-2.5 text-sm last:border-0"
            key={entry.id}
          >
            <span className="flex min-w-0 flex-col">
              <span>{entryLabel(entry, kind)}</span>
              <span className="text-xs text-muted-foreground tabular-nums">
                {formatMediumDate(entry.date)}
                {entry.number ? ` · ${entry.number}` : ''}
              </span>
            </span>
            <span className="shrink-0 tabular-nums">
              {formatInr(entry.amount)}
            </span>
          </li>
        ))}
      </ul>
    </section>
  )
}
