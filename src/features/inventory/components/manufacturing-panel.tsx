import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { FactoryIcon, PlusIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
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
import {
  getFormErrorMessage,
  toastActionError,
} from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { ConfirmDialog } from '#/features/banking/components/cash-bank-form.tsx'
import {
  ListEmpty,
  ListError,
  ListLoading,
} from '#/features/banking/components/list-states.tsx'
import { ManufacturingDialog } from '#/features/inventory/components/manufacturing-dialog.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

export function ManufacturingPanel() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, isReady, capabilities } = useWorkspace()
  const canManage = capabilities.includes('manage_inventory')
  const input = companyId && isReady ? { companyId } : skipToken
  const query = useQuery(trpc.inventory.listManufactures.queryOptions(input))
  const items =
    useQuery(trpc.inventory.listItems.queryOptions(input)).data ?? []
  const cancel = useMutation(trpc.inventory.cancelManufacture.mutationOptions())
  const [creating, setCreating] = React.useState(false)
  const [cancelling, setCancelling] = React.useState<string | null>(null)

  const names = new Map(items.map((item) => [item.id, item.name]))
  const addButton = canManage ? (
    <Button onClick={() => setCreating(true)}>
      <PlusIcon data-icon="inline-start" />
      Manufacture item
    </Button>
  ) : null

  async function cancelEntry(documentNumber: string) {
    if (!companyId) return
    try {
      await cancel.mutateAsync({ companyId, documentNumber })
      await queryClient.invalidateQueries({
        queryKey: trpc.inventory.pathKey(),
      })
      toast.success(`${documentNumber} cancelled`)
    } catch (error) {
      toastActionError(error, 'Could not cancel')
    }
  }

  return (
    <WorkspacePage actions={addButton} title="Manufacturing">
      <Card className="gap-0 overflow-hidden py-0" data-ui="data">
        <CardContent className="p-0">
          {query.isError ? (
            <ListError
              message={getFormErrorMessage(query.error, 'Could not load')}
              onRetry={() => void query.refetch()}
            />
          ) : !query.data ? (
            <ListLoading />
          ) : query.data.length === 0 ? (
            <ListEmpty icon={FactoryIcon} title="Nothing manufactured yet">
              {addButton}
            </ListEmpty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="hidden pl-4 sm:table-cell">
                    Date
                  </TableHead>
                  <TableHead className="pl-4 sm:pl-2">Item made</TableHead>
                  <TableHead className="text-right">Quantity</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Cost
                  </TableHead>
                  <TableHead className="w-0 pr-4">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {query.data.map((row) => (
                  <TableRow key={row.documentNumber}>
                    <TableCell className="hidden pl-4 sm:table-cell">
                      {formatMediumDate(row.date)}
                    </TableCell>
                    <TableCell className="max-w-56 pl-4 sm:max-w-96 sm:pl-2">
                      <span className="flex items-center gap-2 font-medium">
                        <span className="truncate">
                          {names.get(row.itemId)}
                        </span>
                        {row.cancelled ? (
                          <Badge variant="neutral">Cancelled</Badge>
                        ) : null}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {row.documentNumber}
                        {row.batchNo ? ` · Batch ${row.batchNo}` : ''} ·{' '}
                        {row.materials
                          .map(
                            (material) =>
                              `${material.quantity} ${material.unit} ${names.get(material.itemId) ?? ''}`,
                          )
                          .join(', ')}
                        {Number(row.otherCost) > 0
                          ? ` · Other costs ${formatInr(row.otherCost)}`
                          : ''}
                      </span>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">
                      {row.quantity} {row.unit}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'hidden text-right font-mono tabular-nums sm:table-cell',
                        row.cancelled && 'text-muted-foreground line-through',
                      )}
                    >
                      {formatInr(row.cost)}
                    </TableCell>
                    <TableCell className="pr-4 text-right">
                      {canManage && !row.cancelled ? (
                        <Button
                          aria-label={`Cancel ${row.documentNumber}`}
                          onClick={() => setCancelling(row.documentNumber)}
                          size="sm"
                          variant="ghost"
                        >
                          Cancel
                        </Button>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {creating ? (
        <ManufacturingDialog onClose={() => setCreating(false)} />
      ) : null}
      <ConfirmDialog
        confirmLabel="Cancel entry"
        description="The made stock is taken out again and the raw materials come back."
        onConfirm={() => cancelling && void cancelEntry(cancelling)}
        onOpenChange={(open) => {
          if (!open) setCancelling(null)
        }}
        open={cancelling !== null}
        title={`Cancel ${cancelling}?`}
      />
    </WorkspacePage>
  )
}
