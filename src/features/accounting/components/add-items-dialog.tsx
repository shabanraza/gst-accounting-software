import * as React from 'react'
import { ListPlusIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { Checkbox } from '#/components/ui/checkbox.tsx'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog.tsx'
import { Input } from '#/components/ui/input.tsx'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

export type PickedItem = { item: ItemRecord; quantity: string }

const isQuantity = (value: string) => /^\d+(\.\d+)?$/.test(value) && +value > 0

/** Tick several items, give each a quantity, and add them in one go. */
export function AddItemsDialog({
  items,
  onAdd,
}: {
  items: Array<ItemRecord>
  onAdd: (picked: Array<PickedItem>) => void
}) {
  const [open, setOpen] = React.useState(false)
  const [query, setQuery] = React.useState('')
  /** Quantity typed for each ticked item, in the order they were ticked. */
  const [picked, setPicked] = React.useState<Array<[string, string]>>([])
  const quantities = new Map(picked)
  const term = query.trim().toLowerCase()
  const shown = items.filter(
    (item) => item.isActive !== false && item.name.toLowerCase().includes(term),
  )
  const ready =
    picked.length > 0 && picked.every(([, value]) => isQuantity(value))

  function setQuantity(id: string, value: string) {
    setPicked((current) =>
      current.map(([key, old]) => [key, key === id ? value : old]),
    )
  }

  function add() {
    onAdd(
      picked.flatMap(([id, quantity]) => {
        const item = items.find((entry) => entry.id === id)
        return item ? [{ item, quantity }] : []
      }),
    )
    setOpen(false)
  }

  return (
    <Dialog
      onOpenChange={(next) => {
        setOpen(next)
        setPicked([])
        setQuery('')
      }}
      open={open}
    >
      <DialogTrigger asChild>
        <Button type="button" variant="outline">
          <ListPlusIcon data-icon="inline-start" />
          Add many
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add items</DialogTitle>
        </DialogHeader>
        <Input
          aria-label="Search items"
          onChange={(event) => setQuery(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') event.preventDefault()
          }}
          placeholder="Search items"
          value={query}
        />
        <ul className="flex max-h-80 flex-col divide-y overflow-y-auto">
          {shown.map((item) => (
            <li className="flex min-h-11 items-center gap-3" key={item.id}>
              <label className="flex min-w-0 flex-1 items-center gap-3">
                <Checkbox
                  checked={quantities.has(item.id)}
                  onCheckedChange={(checked) =>
                    setPicked((current) =>
                      checked === true
                        ? [...current, [item.id, '1']]
                        : current.filter(([id]) => id !== item.id),
                    )
                  }
                />
                <span className="truncate">{item.name}</span>
              </label>
              {quantities.has(item.id) ? (
                <Input
                  aria-label={`Quantity of ${item.name}`}
                  className="w-20 text-right tabular-nums"
                  inputMode="decimal"
                  onChange={(event) => setQuantity(item.id, event.target.value)}
                  value={quantities.get(item.id)}
                />
              ) : null}
            </li>
          ))}
        </ul>
        <DialogFooter>
          <Button disabled={!ready} onClick={add} type="button">
            Add {picked.length || ''} items
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
