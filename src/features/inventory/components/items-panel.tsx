import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { useNavigate } from '@tanstack/react-router'
import {
  BarcodeIcon,
  DownloadIcon,
  PackageIcon,
  PlusIcon,
  TableIcon,
  UploadIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import { ListMessage } from '#/components/list-page/data-list.tsx'
import {
  MasterDetail,
  MasterList,
} from '#/components/list-page/master-detail.tsx'
import { RowMenu } from '#/components/list-page/row-menu.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { Button } from '#/components/ui/button.tsx'
import { SearchInput } from '#/components/ui/search-input.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectLabel,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { itemsToCsv } from '#/features/exports/masters-export.ts'
import { CreateItemDialog } from '#/features/inventory/components/create-item-dialog.tsx'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import { ItemDetail } from '#/features/inventory/components/item-detail.tsx'
import { selectItems } from '#/features/inventory/item-list.ts'
import { useItemsList } from '#/features/masters/use-master-data.ts'
import { useDebouncedValue } from '#/hooks/use-debounced-value.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { downloadCsvFile } from '#/lib/csv.ts'
import { ItemThumbnail } from '#/features/inventory/components/item-photo.tsx'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { ItemFilter, ItemSort } from '#/features/inventory/item-list.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'
import type { ImeiPair } from '#/features/inventory/item-unit-service.ts'

const handsetStatusLabel = {
  in_stock: 'In stock',
  sold: 'Sold',
  returned: 'Returned to supplier',
}

const filterOptions: Array<{ value: ItemFilter; label: string }> = [
  { value: 'all', label: 'All items' },
  { value: 'product', label: 'Products' },
  { value: 'service', label: 'Services' },
  { value: 'low', label: 'Low stock' },
  { value: 'inactive', label: 'Inactive' },
]

const sortOptions: Array<{ value: ItemSort; label: string }> = [
  { value: 'name', label: 'Name' },
  { value: 'stock', label: 'Most stock' },
  { value: 'value', label: 'Highest value' },
  { value: 'newest', label: 'Newest first' },
]

export function ItemsPanel({
  itemId,
  createOpen,
  onCreateOpenChange,
}: {
  itemId?: string
  createOpen: boolean
  onCreateOpenChange: (open: boolean) => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const {
    companyId,
    capabilities,
    isReady,
    error: workspaceError,
  } = useWorkspace()
  const canEdit = capabilities.includes('manage_inventory')
  const [query, setQuery] = React.useState('')
  const search = useDebouncedValue(query)
  const [filter, setFilter] = React.useState<ItemFilter>('all')
  const [group, setGroup] = React.useState('')
  const [sort, setSort] = React.useState<ItemSort>('name')
  const [editing, setEditing] = React.useState<ItemRecord | null>(null)
  const [correcting, setCorrecting] = React.useState(false)

  const itemsQuery = useItemsList()
  const items = itemsQuery.data
  const balancesQuery = useQuery(
    trpc.inventory.listStockBalances.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const stockById = new Map(
    balancesQuery.data?.map((balance) => [balance.itemId, balance]),
  )
  const stockOf = (item: ItemRecord) =>
    balancesQuery.data
      ? (stockById.get(item.id) ?? {
          quantity: '0',
          value: '0.00',
          // Nothing ever came in, so there is nothing left of it either.
          isLow: item.tracksInventory && Number(item.reorderLevel) > 0,
        })
      : undefined

  const searchedImei = /^\d{15}$/.test(search.trim()) ? search.trim() : ''
  const handsetQuery = useQuery({
    ...trpc.inventory.findHandset.queryOptions(
      companyId && searchedImei ? { companyId, imei: searchedImei } : skipToken,
    ),
    staleTime: 0,
  })
  const handset = searchedImei ? handsetQuery.data : null
  const correctHandset = useMutation(
    trpc.inventory.correctHandset.mutationOptions(),
  )

  const stockForList = new Map(
    items.flatMap((item) => {
      const stock = stockOf(item)
      return stock ? [[item.id, stock] as const] : []
    }),
  )
  const rows = handset
    ? items.filter((item) => item.id === handset.itemId)
    : selectItems(items, stockForList, { search, filter, group, sort })
  const groups = [
    ...new Set(items.map((item) => item.itemGroup).filter(Boolean)),
  ].sort((left, right) => left.localeCompare(right))
  const filtered = Boolean(search.trim() || group || filter !== 'all')
  const clearFilters = () => {
    setQuery('')
    setGroup('')
    setFilter('all')
  }

  // On a computer the first item shows until one is picked.
  const selected = itemId
    ? items.find((item) => item.id === itemId)
    : rows.at(0)

  const stockValue = (balancesQuery.data ?? []).reduce(
    (sum, balance) => sum + Number(balance.value),
    0,
  )
  const lowCount = items.filter(
    (item) => item.isActive !== false && stockForList.get(item.id)?.isLow,
  ).length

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

  return (
    <WorkspacePage
      actions={
        <>
          <RowMenu
            actions={[
              canEdit &&
                items.length > 0 && {
                  label: 'Update many items',
                  icon: TableIcon,
                  onSelect: () =>
                    void navigate({ to: '/app/masters/items-bulk' }),
                },
              {
                label: 'Print barcode labels',
                icon: BarcodeIcon,
                onSelect: () =>
                  void navigate({ to: '/app/masters/item-labels' }),
              },
              canEdit && {
                label: 'Import items',
                icon: UploadIcon,
                onSelect: () => void navigate({ to: '/app/imports' }),
              },
              {
                label: 'Export to Excel (CSV)',
                icon: DownloadIcon,
                disabled: rows.length === 0,
                onSelect: () =>
                  downloadCsvFile(
                    `items-${localCalendarDate()}.csv`,
                    itemsToCsv(
                      rows,
                      (id) => stockForList.get(id)?.quantity ?? '0',
                    ),
                  ),
              },
            ]}
            label="More actions for items"
            size="icon-lg"
            variant="outline"
          />
          {canEdit ? (
            <Button
              onClick={() => onCreateOpenChange(true)}
              size="lg"
              type="button"
            >
              <PlusIcon data-icon="inline-start" />
              New item
            </Button>
          ) : null}
        </>
      }
      title="Items"
    >
      {workspaceError ? (
        <p className="text-sm text-destructive">{workspaceError}</p>
      ) : null}
      {items.length > 0 ? (
        <div className={cn(itemId && 'max-lg:hidden')}>
          <SummaryStrip
            figures={[
              { label: 'Stock value', value: formatInr(stockValue) },
              {
                label: 'Low stock items',
                value: lowCount,
                selected: filter === 'low',
                onSelect: () => {
                  setGroup('')
                  setFilter(filter === 'low' ? 'all' : 'low')
                },
              },
            ]}
            loading={balancesQuery.isPending}
          />
        </div>
      ) : null}
      {handset ? (
        <dl className="grid gap-1 rounded-lg border bg-card p-4 text-sm tabular-nums">
          <div className="flex flex-wrap items-center gap-x-2">
            IMEI {[handset.imei1, handset.imei2].filter(Boolean).join(' / ')}
            {' · '}
            {handsetStatusLabel[handset.status]}
            {canEdit && handset.status === 'in_stock' ? (
              <Button
                onClick={() => setCorrecting(true)}
                size="sm"
                type="button"
                variant="link"
              >
                Correct IMEI
              </Button>
            ) : null}
          </div>
          {handset.billNumber ? (
            <div>
              Bought on bill {handset.billNumber}
              {handset.billDate
                ? `, ${formatMediumDate(handset.billDate)}`
                : ''}
              , from {handset.supplierName}
            </div>
          ) : null}
          {handset.invoiceNumber ? (
            <div>
              Sold on invoice {handset.invoiceNumber}
              {handset.invoiceDate
                ? `, ${formatMediumDate(handset.invoiceDate)}`
                : ''}
              , to {handset.customerName}
            </div>
          ) : null}
        </dl>
      ) : null}
      <MasterDetail
        detail={
          selected ? (
            <ItemDetail
              item={selected}
              key={selected.id}
              onBack={() => void navigate({ to: '/app/masters/items' })}
              onDeleted={() => void navigate({ to: '/app/masters/items' })}
              onEdit={() => setEditing(selected)}
              stock={stockOf(selected)}
            />
          ) : itemId && !itemsQuery.isLoading ? (
            <div className="rounded-lg border bg-card">
              <ListMessage
                action={
                  <Button
                    onClick={() => void navigate({ to: '/app/masters/items' })}
                    type="button"
                    variant="outline"
                  >
                    All items
                  </Button>
                }
                icon={PackageIcon}
                title="This item was not found"
              />
            </div>
          ) : null
        }
        isDetailOpen={Boolean(itemId)}
        list={
          <MasterList
            card={(item) => {
              const stock = stockOf(item)
              return {
                title: item.photoKey ? (
                  <span className="flex items-center gap-2">
                    <ItemThumbnail item={item} />
                    <span className="truncate">{item.name}</span>
                  </span>
                ) : (
                  item.name
                ),
                subtitle: item.isActive === false ? 'Inactive' : item.itemGroup,
                amount: formatInr(item.saleRate),
                amountNote: !item.tracksInventory ? (
                  'Service'
                ) : stock ? (
                  <span
                    className={cn(
                      stock.isLow && 'font-medium text-destructive',
                    )}
                  >
                    {stock.isLow ? 'Low: ' : ''}
                    {Number(stock.quantity)} {item.baseUnit}
                  </span>
                ) : null,
              }
            }}
            empty={{
              title: 'No items yet',
              icon: PackageIcon,
              action: canEdit ? (
                <Button
                  onClick={() => onCreateOpenChange(true)}
                  type="button"
                  variant="outline"
                >
                  Add your first item
                </Button>
              ) : undefined,
            }}
            error={itemsQuery.isError}
            label="Items"
            loading={itemsQuery.isLoading}
            onClearFilters={filtered ? clearFilters : undefined}
            onRetry={() =>
              void queryClient.invalidateQueries({
                queryKey: trpc.inventory.pathKey(),
              })
            }
            onSelect={(item) =>
              void navigate({
                to: '/app/masters/items/$itemId',
                params: { itemId: item.id },
              })
            }
            rowKey={(item) => item.id}
            rows={rows}
            selectedId={selected?.id}
            toolbar={
              <>
                <SearchInput
                  aria-label="Search items"
                  data-list-search=""
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder="Search name, code, barcode or IMEI"
                  type="search"
                  value={query}
                />
                <div className="flex gap-2">
                  <Select
                    onValueChange={(value) => {
                      if (value.startsWith('group:')) {
                        setGroup(value.slice(6))
                        setFilter('all')
                      } else {
                        setGroup('')
                        setFilter(value as ItemFilter)
                      }
                    }}
                    value={group ? `group:${group}` : filter}
                  >
                    <SelectTrigger aria-label="Show" className="min-w-0 flex-1">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {filterOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                      {groups.length > 0 ? (
                        <SelectGroup>
                          <SelectLabel>Groups</SelectLabel>
                          {groups.map((entry) => (
                            <SelectItem key={entry} value={`group:${entry}`}>
                              {entry}
                            </SelectItem>
                          ))}
                        </SelectGroup>
                      ) : null}
                    </SelectContent>
                  </Select>
                  <Select
                    onValueChange={(value) => setSort(value as ItemSort)}
                    value={sort}
                  >
                    <SelectTrigger
                      aria-label="Sort by"
                      className="min-w-0 flex-1"
                    >
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      <SelectGroup>
                        {sortOptions.map((option) => (
                          <SelectItem key={option.value} value={option.value}>
                            {option.label}
                          </SelectItem>
                        ))}
                      </SelectGroup>
                    </SelectContent>
                  </Select>
                </div>
              </>
            }
          />
        }
      />

      {handset && correcting ? (
        <HandsetDialog
          itemName={handset.itemName}
          onClose={() => setCorrecting(false)}
          onSave={handleCorrect}
          single
          value={[{ imei1: handset.imei1, imei2: handset.imei2 }]}
        />
      ) : null}
      <CreateItemDialog onOpenChange={onCreateOpenChange} open={createOpen} />
      <CreateItemDialog
        item={editing}
        onOpenChange={(open) => {
          if (!open) setEditing(null)
        }}
        open={editing !== null}
      />
    </WorkspacePage>
  )
}
