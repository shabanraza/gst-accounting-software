import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  BanIcon,
  BarcodeIcon,
  ChevronLeftIcon,
  CircleCheckIcon,
  HistoryIcon,
  PackageCheckIcon,
  PencilIcon,
  Trash2Icon,
} from 'lucide-react'
import { useNavigate } from '@tanstack/react-router'
import { toast } from 'sonner'

import { DataList } from '#/components/list-page/data-list.tsx'
import { DetailFact } from '#/components/list-page/master-detail.tsx'
import { RowMenu } from '#/components/list-page/row-menu.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { ConfirmDialog } from '#/features/banking/components/cash-bank-form.tsx'
import { VoucherPreviewSheet } from '#/features/documents/components/voucher-preview-sheet.tsx'
import { AdjustStockDialog } from '#/features/inventory/components/adjust-stock-dialog.tsx'
import { ItemThumbnail } from '#/features/inventory/components/item-photo.tsx'
import { stockMovementLabel } from '#/features/inventory/components/item-stock-history-sheet.tsx'
import { stockLabel } from '#/features/inventory/item-list.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { VoucherPreviewTarget } from '#/features/documents/components/voucher-preview-sheet.tsx'
import type { ItemStock } from '#/features/inventory/item-list.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

const PAGE_SIZE = 50

/** The bill behind a stock movement, when it has one to show. */
function documentOf(row: {
  referenceType: string
  referenceId: string
}): VoucherPreviewTarget | null {
  if (row.referenceType.startsWith('sales_invoice')) {
    return { kind: 'sales', id: row.referenceId }
  }
  if (row.referenceType.startsWith('purchase_bill')) {
    return { kind: 'purchase', id: row.referenceId }
  }
  return null
}

export function ItemDetail({
  item,
  stock,
  onBack,
  onEdit,
  onDeleted,
}: {
  item: ItemRecord
  /** Undefined while loading. */
  stock: ItemStock | undefined
  onBack: () => void
  onEdit: () => void
  onDeleted: () => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { companyId, capabilities, godowns, isReady } = useWorkspace()
  const canEdit = capabilities.includes('manage_inventory')
  const [adjusting, setAdjusting] = React.useState(false)
  const [deleting, setDeleting] = React.useState(false)
  const [preview, setPreview] = React.useState<VoucherPreviewTarget | null>(
    null,
  )
  const [limit, setLimit] = React.useState(PAGE_SIZE)
  const active = item.isActive !== false

  const historyQuery = useQuery(
    trpc.inventory.itemStockHistory.queryOptions(
      companyId && isReady && item.tracksInventory
        ? { companyId, itemId: item.id }
        : skipToken,
    ),
  )
  const rows = [...(historyQuery.data?.rows ?? [])].reverse()
  const godownStockQuery = useQuery(
    trpc.inventory.godownStock.queryOptions(
      companyId && isReady && item.tracksInventory && godowns.length > 1
        ? { companyId }
        : skipToken,
    ),
  )
  const byGodown = (godownStockQuery.data ?? []).filter(
    (row) => row.itemId === item.id && Number(row.quantity) !== 0,
  )

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.inventory.pathKey() })
  const setActive = useMutation(
    trpc.inventory.setItemsActive.mutationOptions({
      onSuccess: async () => {
        await refresh()
        toast.success(active ? 'Item made inactive.' : 'Item made active.')
      },
      onError: (error) => toastActionError(error, 'Item not changed'),
    }),
  )
  const deleteItem = useMutation(
    trpc.inventory.deleteItem.mutationOptions({
      onSuccess: async () => {
        onDeleted()
        await refresh()
        toast.success('Item deleted.')
      },
      onError: (error) => toastActionError(error, 'Item not deleted'),
    }),
  )

  const priceNote = item.saleRateInclusive ? ' with GST' : ''
  const hasWholesale = Number(item.wholesaleRate ?? 0) > 0

  return (
    <div className="flex min-w-0 flex-col gap-4">
      <Button
        className="-ml-2 self-start lg:hidden"
        onClick={onBack}
        type="button"
        variant="ghost"
      >
        <ChevronLeftIcon data-icon="inline-start" />
        All items
      </Button>
      <section
        aria-label={item.name}
        className="flex flex-col gap-4 rounded-lg border bg-card p-4"
      >
        <div className="flex items-start justify-between gap-3">
          <ItemThumbnail className="size-16" item={item} />
          <div className="flex min-w-0 flex-1 flex-col gap-1.5">
            <h2 className="text-lg font-semibold break-words">{item.name}</h2>
            <div className="flex flex-wrap gap-1.5">
              {item.tracksInventory ? null : (
                <Badge variant="neutral">Service</Badge>
              )}
              {item.itemGroup ? (
                <Badge variant="neutral">{item.itemGroup}</Badge>
              ) : null}
              {active ? null : <Badge variant="neutral">Inactive</Badge>}
              {stock?.isLow ? <Badge variant="warning">Low stock</Badge> : null}
            </div>
          </div>
          {item.tracksInventory ? (
            <div className="shrink-0 text-right">
              <p className="text-xs text-muted-foreground">Stock on hand</p>
              <p className="text-lg font-semibold tabular-nums sm:text-xl">
                {stock ? stockLabel(item, stock.quantity) : '—'}
              </p>
            </div>
          ) : null}
        </div>

        {canEdit ? (
          <div className="flex flex-wrap gap-2">
            {item.tracksInventory && !item.tracksImei ? (
              <Button
                onClick={() => setAdjusting(true)}
                type="button"
                variant="outline"
              >
                <PackageCheckIcon data-icon="inline-start" />
                Adjust stock
              </Button>
            ) : null}
            <Button onClick={onEdit} type="button" variant="outline">
              <PencilIcon data-icon="inline-start" />
              Edit
            </Button>
            <RowMenu
              actions={[
                item.tracksInventory && {
                  label: 'Print labels',
                  icon: BarcodeIcon,
                  onSelect: () =>
                    void navigate({ to: '/app/masters/item-labels' }),
                },
                {
                  label: active ? 'Make inactive' : 'Make active',
                  icon: active ? BanIcon : CircleCheckIcon,
                  disabled: setActive.isPending,
                  onSelect: () => {
                    if (!companyId) return
                    setActive.mutate({
                      companyId,
                      itemIds: [item.id],
                      isActive: !active,
                    })
                  },
                },
                {
                  label: 'Delete item',
                  icon: Trash2Icon,
                  destructive: true,
                  onSelect: () => setDeleting(true),
                },
              ]}
              label={`More actions for ${item.name}`}
              variant="outline"
            />
          </div>
        ) : null}

        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 border-t pt-4 sm:grid-cols-3 xl:grid-cols-4">
          <DetailFact label={`Sale price${priceNote}`}>
            {formatInr(item.saleRate)}
          </DetailFact>
          <DetailFact label={item.tracksInventory ? 'Purchase price' : 'Cost'}>
            {formatInr(item.purchaseRate)}
          </DetailFact>
          {item.tracksInventory ? (
            <DetailFact label="Stock value">
              {stock ? formatInr(stock.value) : null}
            </DetailFact>
          ) : null}
          {hasWholesale ? (
            <DetailFact label={`Wholesale price${priceNote}`}>
              {Number(item.wholesaleMinQuantity) > 0
                ? `${formatInr(item.wholesaleRate ?? 0)} from ${Number(item.wholesaleMinQuantity)} ${item.baseUnit}`
                : formatInr(item.wholesaleRate ?? 0)}
            </DetailFact>
          ) : null}
          {Number(item.saleDiscountPercent ?? 0) > 0 ? (
            <DetailFact label="Discount on sale">
              {`${Number(item.saleDiscountPercent)}%`}
            </DetailFact>
          ) : null}
          {Number(item.mrp) > 0 ? (
            <DetailFact label="MRP">{formatInr(item.mrp)}</DetailFact>
          ) : null}
          <DetailFact label="GST rate">{`${Number(item.gstRate)}%`}</DetailFact>
          <DetailFact label={item.tracksInventory ? 'HSN code' : 'SAC code'}>
            {item.hsnCode === '0000' ? null : item.hsnCode}
          </DetailFact>
          {Number(item.reorderLevel) > 0 ? (
            <DetailFact label="Low stock warning at">
              {`${Number(item.reorderLevel)} ${item.baseUnit}`}
            </DetailFact>
          ) : null}
          {item.location ? (
            <DetailFact label="Shelf or rack">{item.location}</DetailFact>
          ) : null}
          {item.alias ? (
            <DetailFact label="Item code">{item.alias}</DetailFact>
          ) : null}
          {item.barcode ? (
            <DetailFact label="Barcode">{item.barcode}</DetailFact>
          ) : null}
          {byGodown.map((row) => (
            <DetailFact key={row.godownName} label={`In ${row.godownName}`}>
              {`${Number(row.quantity)} ${item.baseUnit}`}
            </DetailFact>
          ))}
          {item.description ? (
            <div className="col-span-full">
              <DetailFact label="Description">{item.description}</DetailFact>
            </div>
          ) : null}
        </dl>
      </section>

      {item.tracksInventory ? (
        <>
          <h3 className="text-sm font-semibold">Stock history</h3>
          <DataList
            card={(row) => ({
              title: stockMovementLabel(row),
              subtitle: formatMediumDate(row.occurredOn),
              amount: `${row.direction === 'in' ? '+' : '−'}${Number(row.quantity)}`,
              amountNote: `${Number(row.runningBalance)} left`,
            })}
            columns={[
              { id: 'type', header: 'Type', cell: stockMovementLabel },
              {
                id: 'date',
                header: 'Date',
                cell: (row) => formatMediumDate(row.occurredOn),
              },
              ...(godowns.length > 1
                ? [
                    {
                      id: 'godown',
                      header: 'Godown',
                      cell: (row: (typeof rows)[number]) =>
                        row.godownName ?? '—',
                      hideBelow: 'xl' as const,
                    },
                  ]
                : []),
              {
                id: 'in',
                header: 'In',
                align: 'right',
                cell: (row) =>
                  row.direction === 'in' ? Number(row.quantity) : '',
              },
              {
                id: 'out',
                header: 'Out',
                align: 'right',
                cell: (row) =>
                  row.direction === 'out' ? Number(row.quantity) : '',
              },
              {
                id: 'balance',
                header: 'Stock',
                align: 'right',
                cell: (row) => Number(row.runningBalance),
              },
            ]}
            empty={{
              title: 'No stock movement yet',
              icon: HistoryIcon,
              action:
                canEdit && !item.tracksImei ? (
                  <Button
                    onClick={() => setAdjusting(true)}
                    type="button"
                    variant="outline"
                  >
                    Add stock
                  </Button>
                ) : undefined,
            }}
            error={historyQuery.error}
            hasMore={rows.length > limit}
            loading={historyQuery.isPending}
            onLoadMore={() => setLimit((current) => current + PAGE_SIZE)}
            onRetry={() => void historyQuery.refetch()}
            quickAction={(row) => {
              const document = documentOf(row)
              return document ? (
                <Button
                  onClick={() => setPreview(document)}
                  size="sm"
                  type="button"
                  variant="ghost"
                >
                  View bill
                </Button>
              ) : null
            }}
            rowKey={(row) => row.movementId}
            rowLabel={stockMovementLabel}
            rows={rows.slice(0, limit)}
          />
        </>
      ) : null}

      {adjusting ? (
        <AdjustStockDialog item={item} onClose={() => setAdjusting(false)} />
      ) : null}
      <ConfirmDialog
        confirmLabel="Delete item"
        description="It will be removed for good. An item used on a bill or with stock is not deleted; make it inactive instead."
        onConfirm={() => {
          if (companyId) deleteItem.mutate({ companyId, itemId: item.id })
        }}
        onOpenChange={setDeleting}
        open={deleting}
        title={`Delete ${item.name}?`}
      />
      <VoucherPreviewSheet
        intent="view"
        onOpenChange={(open) => {
          if (!open) setPreview(null)
        }}
        open={preview !== null}
        target={preview}
      />
    </div>
  )
}
