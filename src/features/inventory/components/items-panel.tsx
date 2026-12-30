import * as React from 'react'
import { Link } from '@tanstack/react-router'
import {
  BarcodeIcon,
  PackageIcon,
  PencilIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { itemTrackingBadgeIntent } from '#/lib/badge-intent.ts'
import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { SearchInput } from '#/components/ui/search-input.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { formatInr } from '#/lib/format-inr.ts'
import { CreateItemDialog } from '#/features/inventory/components/create-item-dialog.tsx'
import { useItemsList } from '#/features/masters/use-master-data.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import type { ImeiPair } from '#/features/inventory/item-unit-service.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

const handsetStatusLabel = {
  in_stock: 'In stock',
  sold: 'Sold',
  returned: 'Returned to supplier',
}

export function ItemsPanel({
  createOpen,
  onCreateOpenChange,
}: {
  createOpen: boolean
  onCreateOpenChange: (open: boolean) => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, error: workspaceError } = useWorkspace()
  const [deleteTarget, setDeleteTarget] = React.useState<ItemRecord | null>(
    null,
  )
  const deleteItem = useMutation(trpc.inventory.deleteItem.mutationOptions())
  const correctHandset = useMutation(
    trpc.inventory.correctHandset.mutationOptions(),
  )
  const [correcting, setCorrecting] = React.useState(false)
  const [query, setQuery] = React.useState('')
  const [editingItem, setEditingItem] = React.useState<ItemRecord | null>(null)

  const itemsQuery = useItemsList()

  const items = itemsQuery.data
  const searchedImei = /^\d{15}$/.test(query.trim()) ? query.trim() : ''
  const handsetQuery = useQuery({
    ...trpc.inventory.findHandset.queryOptions({
      companyId: companyId ?? '',
      imei: searchedImei,
    }),
    enabled: Boolean(companyId && searchedImei),
    staleTime: 0,
  })
  const handset = searchedImei ? handsetQuery.data : null
  const filtered = items.filter((item) => {
    const haystack =
      `${item.name} ${item.hsnCode} ${item.barcode ?? ''}`.toLowerCase()
    if (handset) return item.id === handset.itemId
    return haystack.includes(query.trim().toLowerCase())
  })

  async function handleCorrect(imeis: Array<ImeiPair>) {
    const next = imeis.at(0)
    if (!companyId || !handset || !next) return
    try {
      await correctHandset.mutateAsync({
        companyId,
        unitId: handset.id,
        ...next,
      })
      await queryClient.invalidateQueries({
        queryKey: trpc.inventory.pathKey(),
      })
      setQuery(next.imei1)
      toast.success('IMEI corrected.')
    } catch (error) {
      toast.error(getFormErrorMessage(error))
    }
  }

  async function handleDelete(item: ItemRecord) {
    if (!companyId) return
    try {
      await deleteItem.mutateAsync({ companyId, itemId: item.id })
      await queryClient.invalidateQueries({
        queryKey: trpc.inventory.listItems.queryKey({ companyId }),
      })
      toast.success('Item deleted.')
    } catch (error) {
      toast.error(getFormErrorMessage(error))
    }
  }

  return (
    <WorkspacePage
      actions={
        <>
          <Button asChild variant="outline">
            <Link to="/app/masters/item-labels">
              <BarcodeIcon data-icon="inline-start" />
              Print labels
            </Link>
          </Button>
          <CreateItemDialog
            onOpenChange={onCreateOpenChange}
            open={createOpen}
            trigger={
              <Button>
                <PlusIcon data-icon="inline-start" />
                New item
              </Button>
            }
          />
        </>
      }
      description="The goods and services you buy and sell, with HSN, GST rate, units and rates."
      title="Items"
    >
      {workspaceError ? (
        <p className="text-sm text-destructive">{workspaceError}</p>
      ) : null}
      {editingItem ? (
        <CreateItemDialog
          item={editingItem}
          key={editingItem.id}
          onOpenChange={(open) => {
            if (!open) setEditingItem(null)
          }}
          open
        />
      ) : null}
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <PackageIcon className="size-4 text-muted-foreground" />
              Item master
            </CardTitle>
            <CardDescription>
              {filtered.length} {filtered.length === 1 ? 'item' : 'items'}
            </CardDescription>
          </div>
          <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
            <SearchInput
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search name, HSN, barcode or IMEI"
              value={query}
              wrapperClassName="w-full max-w-sm"
            />
          </div>
        </CardHeader>
        <CardContent className="px-0">
          {handset ? (
            <dl className="grid gap-1 px-4 pb-3 text-sm tabular-nums">
              <div>
                IMEI{' '}
                {[handset.imei1, handset.imei2].filter(Boolean).join(' / ')}
                {' · '}
                {handsetStatusLabel[handset.status]}
                {handset.status === 'in_stock' ? (
                  <Button
                    onClick={() => setCorrecting(true)}
                    size="xs"
                    type="button"
                    variant="link"
                  >
                    Correct IMEI
                  </Button>
                ) : null}
              </div>
              {handset.billNumber ? (
                <div>
                  Bought on bill {handset.billNumber}, {handset.billDate}, from{' '}
                  {handset.supplierName}
                </div>
              ) : null}
              {handset.invoiceNumber ? (
                <div>
                  Sold on invoice {handset.invoiceNumber}, {handset.invoiceDate}
                  , to {handset.customerName}
                </div>
              ) : null}
            </dl>
          ) : null}
          {handset && correcting ? (
            <HandsetDialog
              itemName={handset.itemName}
              onClose={() => setCorrecting(false)}
              onSave={handleCorrect}
              single
              value={[{ imei1: handset.imei1, imei2: handset.imei2 }]}
            />
          ) : null}
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Name</TableHead>
                <TableHead>Group</TableHead>
                <TableHead>HSN</TableHead>
                <TableHead>GST</TableHead>
                <TableHead>Unit</TableHead>
                <TableHead className="text-right">Purchase</TableHead>
                <TableHead className="text-right">Sale</TableHead>
                <TableHead>Stock</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {itemsQuery.isLoading ? (
                <TableRow>
                  <TableCell
                    className="py-10 text-center text-muted-foreground"
                    colSpan={9}
                  >
                    Loading items…
                  </TableCell>
                </TableRow>
              ) : filtered.length === 0 ? (
                <TableRow>
                  <TableCell
                    className="py-10 text-center text-muted-foreground"
                    colSpan={9}
                  >
                    {query.trim()
                      ? 'No items match your search.'
                      : 'No items yet.'}
                  </TableCell>
                </TableRow>
              ) : (
                filtered.map((item) => (
                  <TableRow key={item.id}>
                    <TableCell className="font-medium">{item.name}</TableCell>
                    <TableCell>{item.itemGroup || '—'}</TableCell>
                    <TableCell className="font-mono text-xs">
                      {item.hsnCode}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary">{item.gstRate}%</Badge>
                    </TableCell>
                    <TableCell>{item.baseUnit}</TableCell>
                    <TableCell className="text-right">
                      {formatInr(item.purchaseRate)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatInr(item.saleRate)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={itemTrackingBadgeIntent(item.tracksInventory)}
                      >
                        {item.tracksInventory ? 'Tracked' : 'Service'}
                      </Badge>
                    </TableCell>
                    <TableCell className="text-right whitespace-nowrap">
                      <Button
                        aria-label={`Edit ${item.name}`}
                        onClick={() => setEditingItem(item)}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <PencilIcon />
                      </Button>
                      <Button
                        aria-label={`Delete ${item.name}`}
                        onClick={() => setDeleteTarget(item)}
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2Icon />
                      </Button>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>
      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setDeleteTarget(null)
        }}
        open={deleteTarget !== null}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {deleteTarget?.name}?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (deleteTarget) void handleDelete(deleteTarget)
              }}
            >
              Delete item
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </WorkspacePage>
  )
}
