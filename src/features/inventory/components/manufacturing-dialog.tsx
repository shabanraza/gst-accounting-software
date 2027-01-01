import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { PlusIcon, Trash2Icon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import { Input } from '#/components/ui/input.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  Field,
  FormDialog,
  MoneyField,
  OptionSelect,
  TextField,
  useFormProblems,
} from '#/features/banking/components/cash-bank-form.tsx'
import { scaledMaterials } from '#/features/inventory/manufacturing-service.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { localCalendarDate } from '#/lib/calendar-date.ts'

type Row = { key: string; itemId: string; quantity: string }

const newRow = (itemId = '', quantity = ''): Row => ({
  key: crypto.randomUUID(),
  itemId,
  quantity,
})
const isQuantity = (value: string) =>
  /^\d+(\.\d{1,3})?$/.test(value.trim()) && Number(value) > 0

export function ManufacturingDialog({ onClose }: { onClose: () => void }) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, isReady } = useWorkspace()
  const input = companyId && isReady ? { companyId } : skipToken
  const allItems =
    useQuery(trpc.inventory.listItems.queryOptions(input)).data ?? []
  const balances =
    useQuery(trpc.inventory.listStockBalances.queryOptions(input)).data ?? []
  const history =
    useQuery(trpc.inventory.listManufactures.queryOptions(input)).data ?? []
  const post = useMutation(trpc.inventory.manufacture.mutationOptions())

  const [today] = React.useState(localCalendarDate)
  const [date, setDate] = React.useState(today)
  const [itemId, setItemId] = React.useState('')
  const [quantity, setQuantity] = React.useState('')
  const [typed, setTyped] = React.useState<Array<Row> | null>(null)
  const [otherCost, setOtherCost] = React.useState('')
  const [batchNo, setBatchNo] = React.useState('')
  const [expiryDate, setExpiryDate] = React.useState('')

  const items = allItems.filter(
    (item) => item.tracksInventory && !item.tracksImei,
  )
  const options = (list: typeof items) =>
    list.map((item) => ({ value: item.id, label: item.name }))
  const inStock = (id: string) => {
    const item = items.find((row) => row.id === id)
    if (!item) return undefined
    const balance = balances.find((row) => row.itemId === id)
    return `In stock: ${balance?.quantity ?? '0'} ${item.baseUnit}`
  }

  // Until the rows are touched, they follow the last time this item was made.
  const last = history.find((row) => row.itemId === itemId && !row.cancelled)
  const rows =
    typed ??
    (last
      ? scaledMaterials(
          last,
          isQuantity(quantity) ? quantity : last.quantity,
        ).map((row) => ({ key: row.itemId, ...row }))
      : [{ key: 'first', itemId: '', quantity: '' }])
  const change = (key: string, patch: Partial<Row>) =>
    setTyped(rows.map((row) => (row.key === key ? { ...row, ...patch } : row)))

  const byBatch = items.find((item) => item.id === itemId)?.tracksBatch
  const filled = rows.filter((row) => row.itemId || row.quantity.trim())
  const form = useFormProblems({
    'made-item': !itemId && 'Choose the item you are making',
    'made-quantity': !isQuantity(quantity) && 'Enter the quantity made',
    'made-batch': byBatch && !batchNo.trim() && 'Enter the batch number',
    'made-cost':
      otherCost.trim() !== '' &&
      !/^\d{1,12}(\.\d{1,2})?$/.test(otherCost.trim()) &&
      'Use numbers only, like 150 or 150.50',
    'materials-0':
      filled.length === 0
        ? 'Add at least one raw material'
        : filled.some((row) => !row.itemId || !isQuantity(row.quantity)) &&
          'Give every raw material an item and a quantity',
  })

  async function save() {
    if (!companyId || !form.validate()) return
    try {
      const entry = await post.mutateAsync({
        companyId,
        date,
        itemId,
        quantity: quantity.trim(),
        materials: filled.map((row) => ({
          itemId: row.itemId,
          quantity: row.quantity.trim(),
        })),
        otherCost: otherCost.trim(),
        batchNo: byBatch ? batchNo.trim() : '',
        expiryDate: byBatch ? expiryDate : '',
      })
      await queryClient.invalidateQueries({
        queryKey: trpc.inventory.pathKey(),
      })
      toast.success(`${entry.documentNumber} saved`)
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save')
    }
  }

  return (
    <FormDialog
      dirty={Boolean(
        itemId || quantity || typed || otherCost || date !== today,
      )}
      onOpenChange={(open) => !open && onClose()}
      onSubmit={() => void save()}
      open
      pending={post.isPending}
      submitLabel="Save"
      title="Manufacture item"
      wide
    >
      <Field
        error={form.error('made-item')}
        hint={inStock(itemId)}
        id="made-item"
        label="Item made"
      >
        <OptionSelect
          error={form.error('made-item')}
          id="made-item"
          onValueChange={(value) => {
            setItemId(value)
            setTyped(null)
          }}
          options={options(items)}
          placeholder="Choose item"
          value={itemId}
        />
      </Field>
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          error={form.error('made-quantity')}
          id="made-quantity"
          inputMode="decimal"
          label="Quantity made"
          onValueChange={setQuantity}
          value={quantity}
        />
        <Field id="made-date" label="Date">
          <DatePicker id="made-date" onChange={setDate} value={date} />
        </Field>
      </div>
      {byBatch ? (
        <div className="grid gap-4 sm:grid-cols-2">
          <TextField
            error={form.error('made-batch')}
            id="made-batch"
            label="Batch no."
            maxLength={60}
            onValueChange={setBatchNo}
            value={batchNo}
          />
          <Field id="made-expiry" label="Expiry date (optional)">
            <DatePicker
              id="made-expiry"
              onChange={setExpiryDate}
              value={expiryDate}
            />
          </Field>
        </div>
      ) : null}
      <Field
        error={form.error('materials-0')}
        id="materials-0"
        label="Raw materials used"
      >
        <div className="flex flex-col gap-2">
          {rows.map((row, index) => (
            <div className="flex items-start gap-2" key={row.key}>
              <div className="flex min-w-0 flex-1 flex-col gap-1">
                <OptionSelect
                  id={`material-item-${index}`}
                  onValueChange={(value) => change(row.key, { itemId: value })}
                  options={options(items.filter((item) => item.id !== itemId))}
                  placeholder="Choose material"
                  value={row.itemId}
                />
                <p className="text-xs text-muted-foreground tabular-nums">
                  {inStock(row.itemId)}
                </p>
              </div>
              <Input
                aria-label={`Quantity of material ${index + 1}`}
                className="w-24 text-right tabular-nums"
                inputMode="decimal"
                onChange={(event) =>
                  change(row.key, { quantity: event.target.value })
                }
                placeholder="Qty"
                value={row.quantity}
              />
              <Button
                aria-label={`Remove material ${index + 1}`}
                disabled={rows.length === 1}
                onClick={() =>
                  setTyped(rows.filter((entry) => entry.key !== row.key))
                }
                size="icon-sm"
                type="button"
                variant="ghost"
              >
                <Trash2Icon />
              </Button>
            </div>
          ))}
          <Button
            className="self-start"
            onClick={() => setTyped([...rows, newRow()])}
            size="sm"
            type="button"
            variant="outline"
          >
            <PlusIcon data-icon="inline-start" />
            Add material
          </Button>
        </div>
      </Field>
      <MoneyField
        error={form.error('made-cost')}
        id="made-cost"
        label="Labour and other costs"
        onValueChange={setOtherCost}
        value={otherCost}
      />
    </FormDialog>
  )
}
