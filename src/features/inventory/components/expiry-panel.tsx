import { skipToken, useQuery } from '@tanstack/react-query'
import { CalendarClockIcon } from 'lucide-react'

import { Badge } from '#/components/ui/badge.tsx'
import { Card, CardContent } from '#/components/ui/card.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  ListEmpty,
  ListError,
  ListLoading,
} from '#/features/banking/components/list-states.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'

const SOON_DAYS = 60

function status(expiryDate: string) {
  if (!expiryDate) return null
  const days = Math.ceil(
    (Date.parse(expiryDate) - Date.parse(localCalendarDate())) / 86400000,
  )
  if (days < 0) return <Badge variant="destructive">Expired</Badge>
  if (days <= SOON_DAYS) {
    return <Badge variant="warning">{days} days left</Badge>
  }
  return null
}

/** Stock of batch-kept items, soonest expiry first. */
export function ExpiryPanel() {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const query = useQuery(
    trpc.inventory.batches.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
      { staleTime: 0 },
    ),
  )
  const rows = query.data ?? []

  return (
    <WorkspacePage title="Batch expiry">
      {query.isError ? (
        <ListError
          message="Could not load batches."
          onRetry={() => void query.refetch()}
        />
      ) : !query.data ? (
        <ListLoading />
      ) : rows.length === 0 ? (
        <ListEmpty icon={CalendarClockIcon} title="No batches in stock" />
      ) : (
        <Card data-ui="data">
          <CardContent className="overflow-x-auto px-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Item</TableHead>
                  <TableHead>Batch</TableHead>
                  <TableHead>Expiry</TableHead>
                  <TableHead className="text-right">In stock</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => (
                  <TableRow key={`${row.itemId}-${row.batchNo}`}>
                    <TableCell className="font-medium">
                      {row.itemName}
                    </TableCell>
                    <TableCell>{row.batchNo || 'No batch'}</TableCell>
                    <TableCell>
                      <span className="flex items-center gap-2 whitespace-nowrap">
                        {row.expiryDate
                          ? formatMediumDate(row.expiryDate)
                          : '—'}
                        {status(row.expiryDate)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.quantity} {row.unit}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </CardContent>
        </Card>
      )}
    </WorkspacePage>
  )
}
