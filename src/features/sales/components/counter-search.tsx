import * as React from 'react'
import { PlusIcon, ScanBarcodeIcon } from 'lucide-react'

import {
  InputGroup,
  InputGroupAddon,
  InputGroupInput,
} from '#/components/ui/input-group.tsx'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { CounterHandset } from '#/features/sales/counter-bill.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

type Match = { key: string; item: ItemRecord; handset?: CounterHandset }

type CounterSearchProps = {
  inputRef: React.RefObject<HTMLInputElement | null>
  items: Array<ItemRecord>
  /** Handsets the counter can sell. */
  handsets: Array<CounterHandset>
  stockByItem: Map<string, string>
  rateFor: (item: ItemRecord) => string
  /** Tries an exact barcode or IMEI; false when nothing has it. */
  onScan: (code: string) => boolean
  onPick: (item: ItemRecord, handset?: CounterHandset) => void
  onCreate?: () => void
  error: string | null
  onTyping: () => void
}

const LIMIT = 8

function findMatches(
  query: string,
  items: Array<ItemRecord>,
  handsets: Array<CounterHandset>,
): Array<Match> {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return []
  const matches: Array<Match> = items
    .filter((item) => {
      const text =
        `${item.name} ${item.barcode ?? ''} ${item.hsnCode}`.toLowerCase()
      return words.every((word) => text.includes(word))
    })
    .slice(0, LIMIT)
    .map((item) => ({ key: item.id, item }))
  // The last digits of an IMEI are enough to find a phone.
  if (/^\d{4,}$/.test(query)) {
    for (const handset of handsets) {
      if (matches.length >= LIMIT) break
      if (!`${handset.imei1} ${handset.imei2}`.includes(query)) continue
      const item = items.find((entry) => entry.id === handset.itemId)
      if (item) matches.push({ key: handset.id, item, handset })
    }
  }
  return matches
}

/** The one box for scanning and searching; it takes the cursor back after use. */
export function CounterSearch({
  inputRef,
  items,
  handsets,
  stockByItem,
  rateFor,
  onScan,
  onPick,
  onCreate,
  error,
  onTyping,
}: CounterSearchProps) {
  const listId = React.useId()
  const [query, setQuery] = React.useState('')
  const [highlighted, setHighlighted] = React.useState(0)
  const [open, setOpen] = React.useState(false)
  const trimmed = query.trim()
  const matches = findMatches(trimmed, items, handsets)
  const showList = open && trimmed !== ''

  function clear() {
    setQuery('')
    setHighlighted(0)
    setOpen(false)
  }

  function choose(match: Match) {
    clear()
    onPick(match.item, match.handset)
  }

  function handleKeyDown(event: React.KeyboardEvent) {
    if (event.key === 'Escape') {
      clear()
      return
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      if (matches.length === 0) return
      event.preventDefault()
      const step = event.key === 'ArrowDown' ? 1 : -1
      setHighlighted(
        (current) => (current + step + matches.length) % matches.length,
      )
      return
    }
    if (event.key !== 'Enter' || trimmed === '') return
    event.preventDefault()
    if (onScan(trimmed)) {
      clear()
      return
    }
    const match = matches.at(highlighted)
    if (match) choose(match)
    else inputRef.current?.select()
  }

  return (
    <div className="relative">
      <InputGroup className="h-10 bg-card">
        <InputGroupAddon>
          <ScanBarcodeIcon />
        </InputGroupAddon>
        <InputGroupInput
          aria-activedescendant={
            showList && matches.length > 0
              ? `${listId}-${highlighted}`
              : undefined
          }
          aria-autocomplete="list"
          aria-controls={listId}
          aria-describedby={error ? `${listId}-error` : undefined}
          aria-expanded={showList}
          aria-invalid={error ? true : undefined}
          aria-label="Scan or search an item"
          autoComplete="off"
          className="text-sm"
          onBlur={() => setOpen(false)}
          onChange={(event) => {
            setQuery(event.target.value)
            setHighlighted(0)
            setOpen(true)
            onTyping()
          }}
          onFocus={() => setOpen(true)}
          onKeyDown={handleKeyDown}
          placeholder="Scan barcode or IMEI, or type a name"
          ref={inputRef}
          role="combobox"
          spellCheck={false}
          value={query}
        />
      </InputGroup>
      {error ? (
        <p
          className="mt-1 text-xs text-destructive"
          id={`${listId}-error`}
          role="alert"
        >
          {error}
        </p>
      ) : null}
      <div
        className={cn(
          'absolute inset-x-0 top-full z-30 mt-1 max-h-80 overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-(--elevation-2) ring-1 ring-foreground/10',
          !showList && 'hidden',
        )}
        // Keeps the cursor in the box while an option is clicked.
        onMouseDown={(event) => event.preventDefault()}
      >
        <div aria-label="Items" id={listId} role="listbox">
          {matches.map((match, index) => {
            const stock = stockByItem.get(match.item.id)
            return (
              <div
                aria-selected={index === highlighted}
                className="flex cursor-pointer items-center gap-3 rounded-md px-2 py-2 text-sm aria-selected:bg-accent aria-selected:text-accent-foreground"
                id={`${listId}-${index}`}
                key={match.key}
                onClick={() => choose(match)}
                onMouseMove={() => setHighlighted(index)}
                role="option"
              >
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{match.item.name}</span>
                  {match.handset ? (
                    <span className="truncate font-mono text-xs text-muted-foreground">
                      {match.handset.imei1}
                    </span>
                  ) : match.item.tracksInventory ? (
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {Number(stock ?? 0)} {match.item.baseUnit} in stock
                    </span>
                  ) : null}
                </span>
                <span className="tabular-nums">
                  {formatInr(rateFor(match.item))}
                </span>
              </div>
            )
          })}
        </div>
        {matches.length === 0 ? (
          <p className="px-2 py-2 text-sm text-muted-foreground">
            No item found for “{trimmed}”.
          </p>
        ) : null}
        {onCreate ? (
          <button
            className="flex w-full items-center gap-2 rounded-md px-2 py-2 text-left text-sm font-medium text-primary hover:bg-accent"
            onClick={() => {
              clear()
              onCreate()
            }}
            tabIndex={-1}
            type="button"
          >
            <PlusIcon className="size-4" />
            Add new item
          </button>
        ) : null}
      </div>
    </div>
  )
}
