import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { ChevronLeftIcon, PackageIcon } from 'lucide-react'
import { toast } from 'sonner'

import { ListMessage } from '#/components/list-page/data-list.tsx'
import { RowMenu } from '#/components/list-page/row-menu.tsx'
import { Button } from '#/components/ui/button.tsx'
import { Checkbox } from '#/components/ui/checkbox.tsx'
import { Input } from '#/components/ui/input.tsx'
import { SearchInput } from '#/components/ui/search-input.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { useLeaveGuard } from '#/components/use-leave-guard.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  ConfirmDialog,
  OptionSelect,
} from '#/features/banking/components/cash-bank-form.tsx'
import {
  bulkChanges,
  cellProblem,
  cellValue,
  editCell,
} from '#/features/inventory/bulk-items-edit.ts'
import { useItemsList } from '#/features/masters/use-master-data.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { cn } from '#/lib/utils.ts'

import type { BulkEdits } from '#/features/inventory/bulk-items-edit.ts'
import type { BulkItemField } from '#/features/inventory/bulk-items-service.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

const PAGE_SIZE = 100

const columns: Array<{
  field: BulkItemField
  label: string
  isText?: boolean
  width: string
}> = [
  { field: 'saleRate', label: 'Sale price', width: 'min-w-28' },
  { field: 'purchaseRate', label: 'Purchase price', width: 'min-w-28' },
  { field: 'gstRate', label: 'GST %', width: 'min-w-20' },
  { field: 'hsnCode', label: 'HSN / SAC', isText: true, width: 'min-w-28' },
  { field: 'itemGroup', label: 'Group', isText: true, width: 'min-w-36' },
  { field: 'mrp', label: 'MRP', width: 'min-w-28' },
  { field: 'wholesaleRate', label: 'Wholesale price', width: 'min-w-28' },
  {
    field: 'wholesaleMinQuantity',
    label: 'Wholesale from qty',
    width: 'min-w-28',
  },
  { field: 'reorderLevel', label: 'Low stock at', width: 'min-w-24' },
]

const cellId = (row: number, column: number) => `bulk-${row}-${column}`

export function BulkItemsPage() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, capabilities } = useWorkspace()
  const canEdit = capabilities.includes('manage_inventory')
  const itemsQuery = useItemsList()
  const [query, setQuery] = React.useState('')
  const [limit, setLimit] = React.useState(PAGE_SIZE)
  const [edits, setEdits] = React.useState<BulkEdits>({})
  const [picked, setPicked] = React.useState<ReadonlySet<string>>(new Set())
  const [fillField, setFillField] = React.useState<BulkItemField>('gstRate')
  const [fillValue, setFillValue] = React.useState('')
  const [deleting, setDeleting] = React.useState(false)
  const [problem, setProblem] = React.useState<string | null>(null)

  const items = [...itemsQuery.data].sort((left, right) =>
    left.name.localeCompare(right.name),
  )
  const text = query.trim().toLowerCase()
  const matching = items.filter((item) =>
    `${item.name} ${item.itemGroup} ${item.hsnCode} ${item.alias}`
      .toLowerCase()
      .includes(text),
  )
  const rows = matching.slice(0, limit)
  const pickedItems = items.filter((item) => picked.has(item.id))
  const allPicked =
    matching.length > 0 && matching.every((item) => picked.has(item.id))
  const changes = bulkChanges(items, edits)
  const changedCells = changes.reduce(
    (count, change) => count + Object.keys(change.patch).length,
    0,
  )

  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.inventory.pathKey() })
  const save = useMutation(trpc.inventory.bulkUpdateItems.mutationOptions())
  const setActive = useMutation(trpc.inventory.setItemsActive.mutationOptions())
  const remove = useMutation(trpc.inventory.bulkDeleteItems.mutationOptions())
  const pending = save.isPending || setActive.isPending || remove.isPending
  const leaveGuard = useLeaveGuard(changedCells > 0)

  function moveTo(row: number, column: number) {
    const input = document.getElementById(cellId(row, column))
    if (!(input instanceof HTMLInputElement)) return
    input.focus()
    input.select()
  }

  /** A block copied from a spreadsheet fills the cells right and below. */
  function paste(
    event: React.ClipboardEvent<HTMLInputElement>,
    row: number,
    column: number,
  ) {
    const block = event.clipboardData.getData('text').replace(/\r?\n$/, '')
    if (!/[\t\n]/.test(block)) return
    event.preventDefault()
    let next = edits
    block.split(/\r?\n/).forEach((line, down) => {
      const item = rows.at(row + down)
      if (!item) return
      line.split('\t').forEach((value, across) => {
        const target = columns.at(column + across)
        if (target) next = editCell(next, item, target.field, value.trim())
      })
    })
    setEdits(next)
  }

  function fill() {
    let next = edits
    for (const item of pickedItems) {
      next = editCell(next, item, fillField, fillValue.trim())
    }
    setEdits(next)
  }

  async function handleSave() {
    if (!companyId) return
    setProblem(null)
    for (const item of items) {
      const wrong = columns.find(({ field }) => cellProblem(item, field, edits))
      if (!wrong) continue
      setProblem(
        `${item.name}, ${wrong.label}: ${cellProblem(item, wrong.field, edits)}`,
      )
      const row = rows.indexOf(item)
      if (row >= 0) moveTo(row, columns.indexOf(wrong))
      return
    }
    try {
      const { updatedCount } = await save.mutateAsync({ companyId, changes })
      await refresh()
      setEdits({})
      toast.success(
        `${updatedCount} ${updatedCount === 1 ? 'item' : 'items'} updated.`,
      )
    } catch (error) {
      setProblem(getFormErrorMessage(error))
    }
  }

  async function changeActive(isActive: boolean) {
    if (!companyId) return
    setProblem(null)
    try {
      const { changedCount } = await setActive.mutateAsync({
        companyId,
        itemIds: [...picked],
        isActive,
      })
      await refresh()
      setPicked(new Set())
      toast.success(
        `${changedCount} ${changedCount === 1 ? 'item' : 'items'} made ${isActive ? 'active' : 'inactive'}.`,
      )
    } catch (error) {
      setProblem(getFormErrorMessage(error))
    }
  }

  async function deletePicked() {
    if (!companyId) return
    setProblem(null)
    try {
      const { deletedCount, kept } = await remove.mutateAsync({
        companyId,
        itemIds: [...picked],
      })
      await refresh()
      // What could not be deleted stays ticked, ready to be made inactive.
      setPicked(new Set(kept.map((entry) => entry.itemId)))
      if (deletedCount > 0) {
        toast.success(
          `${deletedCount} ${deletedCount === 1 ? 'item' : 'items'} deleted.`,
        )
      }
      if (kept.length > 0) {
        setProblem(
          `Kept because of stock or bills: ${items
            .filter((item) => kept.some((entry) => entry.itemId === item.id))
            .map((item) => item.name)
            .join(
              ', ',
            )}. You can make ${kept.length === 1 ? 'it' : 'them'} inactive.`,
        )
      }
    } catch (error) {
      setProblem(getFormErrorMessage(error))
    }
  }

  const togglePicked = (item: ItemRecord, on: boolean) =>
    setPicked((current) => {
      const next = new Set(current)
      if (on) next.add(item.id)
      else next.delete(item.id)
      return next
    })

  return (
    <WorkspacePage
      actions={
        <>
          <Button asChild size="lg" variant="outline">
            <Link to="/app/masters/items">
              <ChevronLeftIcon data-icon="inline-start" />
              Items
            </Link>
          </Button>
          <Button
            disabled={!canEdit || pending || changedCells === 0}
            onClick={() => void handleSave()}
            size="lg"
            type="button"
          >
            {save.isPending
              ? 'Saving…'
              : changedCells > 0
                ? `Save ${changedCells} ${changedCells === 1 ? 'change' : 'changes'}`
                : 'Save changes'}
          </Button>
        </>
      }
      title="Update many items"
    >
      <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
        <SearchInput
          aria-label="Search items"
          data-list-search=""
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search name, group or HSN"
          type="search"
          value={query}
          wrapperClassName="w-full lg:max-w-xs"
        />
        {picked.size > 0 ? (
          <div className="flex flex-wrap items-center gap-2 lg:ml-auto">
            <span className="text-sm tabular-nums">{picked.size} selected</span>
            <div className="w-40">
              <OptionSelect
                id="bulk-fill-field"
                onValueChange={(value) => setFillField(value as BulkItemField)}
                options={columns.map((column) => ({
                  value: column.field,
                  label: column.label,
                }))}
                value={fillField}
              />
            </div>
            <Input
              aria-label="Value for the selected items"
              className="w-28"
              onChange={(event) => setFillValue(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === 'Enter') fill()
              }}
              placeholder="Value"
              value={fillValue}
            />
            <Button onClick={fill} type="button" variant="outline">
              Fill
            </Button>
            <RowMenu
              actions={[
                {
                  label: 'Make active',
                  onSelect: () => void changeActive(true),
                },
                {
                  label: 'Make inactive',
                  onSelect: () => void changeActive(false),
                },
                {
                  label: 'Delete',
                  destructive: true,
                  onSelect: () => setDeleting(true),
                },
              ]}
              label="Actions for the selected items"
              variant="outline"
            />
          </div>
        ) : null}
      </div>

      {problem ? (
        <p className="text-sm text-destructive" role="alert">
          {problem}
        </p>
      ) : null}

      <div className="overflow-hidden rounded-lg border bg-card">
        {!itemsQuery.isLoading && rows.length === 0 ? (
          <ListMessage
            action={
              text ? (
                <Button
                  onClick={() => setQuery('')}
                  type="button"
                  variant="outline"
                >
                  Clear search
                </Button>
              ) : undefined
            }
            icon={PackageIcon}
            title={text ? 'Nothing matches' : 'No items yet'}
          />
        ) : (
          <Table>
            <TableHeader className="bg-muted/40">
              <TableRow className="hover:bg-transparent">
                <TableHead className="w-10 pl-3">
                  <Checkbox
                    aria-label="Select all items"
                    checked={allPicked}
                    onCheckedChange={(checked) =>
                      setPicked(
                        checked === true
                          ? new Set(matching.map((item) => item.id))
                          : new Set(),
                      )
                    }
                  />
                </TableHead>
                <TableHead className="min-w-40 bg-card sm:sticky sm:left-0 sm:z-10">
                  Item
                </TableHead>
                {columns.map((column) => (
                  <TableHead
                    className={cn(column.width, !column.isText && 'text-right')}
                    key={column.field}
                  >
                    {column.label}
                  </TableHead>
                ))}
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((item, row) => (
                <TableRow key={item.id}>
                  <TableCell className="pl-3">
                    <Checkbox
                      aria-label={`Select ${item.name}`}
                      checked={picked.has(item.id)}
                      onCheckedChange={(checked) =>
                        togglePicked(item, checked === true)
                      }
                    />
                  </TableCell>
                  <TableCell className="max-w-56 bg-card text-sm font-medium sm:sticky sm:left-0 sm:z-10">
                    <div className="truncate" title={item.name}>
                      {item.name}
                    </div>
                    {item.isActive === false ? (
                      <div className="text-xs font-normal text-muted-foreground">
                        Inactive
                      </div>
                    ) : null}
                  </TableCell>
                  {columns.map(({ field, label, isText }, column) => {
                    const wrong = cellProblem(item, field, edits)
                    const changed = edits[item.id]?.[field] !== undefined
                    // A service keeps no stock.
                    const disabled =
                      !canEdit ||
                      (field === 'reorderLevel' && !item.tracksInventory)
                    return (
                      <TableCell className="p-0.5" key={field}>
                        <Input
                          aria-invalid={wrong ? true : undefined}
                          aria-label={`${label} of ${item.name}`}
                          autoComplete="off"
                          className={cn(
                            'h-8 rounded-sm border-transparent bg-transparent text-sm shadow-none dark:bg-transparent',
                            !isText && 'text-right font-mono tabular-nums',
                            changed && 'bg-info/15 font-medium dark:bg-info/20',
                          )}
                          disabled={disabled}
                          id={cellId(row, column)}
                          inputMode={isText ? 'text' : 'decimal'}
                          onChange={(event) =>
                            setEdits((current) =>
                              editCell(
                                current,
                                item,
                                field,
                                event.target.value,
                              ),
                            )
                          }
                          onFocus={(event) => event.target.select()}
                          onKeyDown={(event) => {
                            const step =
                              event.key === 'Enter' || event.key === 'ArrowDown'
                                ? 1
                                : event.key === 'ArrowUp'
                                  ? -1
                                  : 0
                            if (step === 0) return
                            event.preventDefault()
                            moveTo(row + step, column)
                          }}
                          onPaste={(event) => paste(event, row, column)}
                          title={wrong ?? undefined}
                          value={cellValue(item, field, edits)}
                        />
                      </TableCell>
                    )
                  })}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        )}
      </div>
      {matching.length > rows.length ? (
        <div className="flex justify-center">
          <Button
            onClick={() => setLimit((current) => current + PAGE_SIZE)}
            type="button"
            variant="outline"
          >
            Show more ({matching.length - rows.length})
          </Button>
        </div>
      ) : null}

      <ConfirmDialog
        confirmLabel="Delete"
        description="Items that have stock or are on a bill are kept. The rest are removed for good."
        onConfirm={() => void deletePicked()}
        onOpenChange={setDeleting}
        open={deleting}
        title={`Delete ${picked.size} ${picked.size === 1 ? 'item' : 'items'}?`}
      />
      {leaveGuard.dialog}
    </WorkspacePage>
  )
}
