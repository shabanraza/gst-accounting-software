import * as React from 'react'
import { RotateCwIcon, SearchXIcon, TriangleAlertIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { ListMessage } from '#/components/list-page/data-list.tsx'
import type { ListCard } from '#/components/list-page/data-list.tsx'
import { Button } from '#/components/ui/button.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import { cn } from '#/lib/utils.ts'

const PAGE_SIZE = 200

/**
 * A list on the left and the chosen record on the right. On a phone only one
 * of them shows: the list, or the record once one is open.
 */
export function MasterDetail({
  list,
  detail,
  isDetailOpen,
}: {
  list: React.ReactNode
  detail: React.ReactNode
  isDetailOpen: boolean
}) {
  return (
    <div className="grid min-w-0 gap-4 lg:grid-cols-[20rem_minmax(0,1fr)] lg:items-start">
      <div className={cn('min-w-0', isDetailOpen && 'max-lg:hidden')}>
        {list}
      </div>
      <div className={cn('min-w-0', !isDetailOpen && 'max-lg:hidden')}>
        {detail}
      </div>
    </div>
  )
}

export function MasterList<T>({
  toolbar,
  rows,
  rowKey,
  card,
  selectedId,
  onSelect,
  loading,
  error,
  onRetry,
  empty,
  onClearFilters,
  label,
}: {
  /** Search and filters, kept in view above the rows. */
  toolbar: React.ReactNode
  rows: Array<T>
  rowKey: (row: T) => string
  card: (row: T) => ListCard
  selectedId?: string
  onSelect: (row: T) => void
  loading?: boolean
  error?: boolean
  onRetry?: () => void
  empty: { title: string; icon: LucideIcon; action?: React.ReactNode }
  /** Set when a search or filter is on, so no rows means "no match". */
  onClearFilters?: () => void
  label: string
}) {
  const [limit, setLimit] = React.useState(PAGE_SIZE)
  const shown = rows.slice(0, limit)

  /** Arrow keys walk the list, as in a mail app. */
  function handleKeyDown(event: React.KeyboardEvent<HTMLUListElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return
    const buttons = [
      ...event.currentTarget.querySelectorAll<HTMLButtonElement>('button'),
    ]
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement)
    const next = buttons.at(
      event.key === 'ArrowDown' ? index + 1 : Math.max(index - 1, 0),
    )
    if (!next) return
    event.preventDefault()
    next.focus()
  }

  return (
    <div
      className="flex flex-col overflow-hidden rounded-lg border bg-card lg:max-h-[calc(100dvh-12rem)]"
      data-ui="data"
    >
      <div className="flex flex-col gap-2 border-b p-3">{toolbar}</div>
      {loading ? (
        <div aria-label="Loading" role="status">
          {Array.from({ length: 7 }, (_, index) => (
            <div
              className="flex items-center gap-4 border-b px-4 py-4 last:border-0"
              key={index}
            >
              <Skeleton className="h-4 flex-1" />
              <Skeleton className="h-4 w-16" />
            </div>
          ))}
        </div>
      ) : error && rows.length === 0 ? (
        <ListMessage
          action={
            onRetry ? (
              <Button onClick={onRetry} type="button" variant="outline">
                <RotateCwIcon data-icon="inline-start" />
                Try again
              </Button>
            ) : null
          }
          description="Check your internet connection."
          icon={TriangleAlertIcon}
          title="Could not load this list"
        />
      ) : rows.length === 0 && onClearFilters ? (
        <ListMessage
          action={
            <Button onClick={onClearFilters} type="button" variant="outline">
              Clear filters
            </Button>
          }
          icon={SearchXIcon}
          title="Nothing matches"
        />
      ) : rows.length === 0 ? (
        <ListMessage
          action={empty.action}
          icon={empty.icon}
          title={empty.title}
        />
      ) : (
        <div className="min-h-0 overflow-y-auto">
          <ul aria-label={label} onKeyDown={handleKeyDown}>
            {shown.map((row) => {
              const id = rowKey(row)
              const content = card(row)
              return (
                <li className="border-b last:border-0" key={id}>
                  <button
                    aria-current={id === selectedId ? 'true' : undefined}
                    className="flex w-full items-start gap-3 border-l-2 border-transparent px-4 py-3 text-left transition-colors duration-(--duration-fast) outline-none hover:bg-muted/50 focus-visible:bg-muted lg:py-2.5 lg:aria-[current=true]:border-primary lg:aria-[current=true]:bg-muted"
                    onClick={() => onSelect(row)}
                    type="button"
                  >
                    <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                      <span className="truncate text-sm font-medium">
                        {content.title}
                      </span>
                      {content.subtitle ? (
                        <span className="truncate text-xs text-muted-foreground">
                          {content.subtitle}
                        </span>
                      ) : null}
                    </span>
                    <span className="flex shrink-0 flex-col items-end gap-0.5 text-sm tabular-nums">
                      {content.amount}
                      {content.amountNote ? (
                        <span className="text-xs text-muted-foreground">
                          {content.amountNote}
                        </span>
                      ) : null}
                    </span>
                  </button>
                </li>
              )
            })}
          </ul>
          {rows.length > shown.length ? (
            <div className="border-t p-2">
              <Button
                className="w-full"
                onClick={() => setLimit((current) => current + PAGE_SIZE)}
                type="button"
                variant="ghost"
              >
                Show more ({rows.length - shown.length})
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  )
}

/** One label and value of a record's details. */
export function DetailFact({
  label,
  children,
}: {
  label: string
  children: React.ReactNode
}) {
  return (
    <div className="flex min-w-0 flex-col gap-0.5">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="text-sm break-words tabular-nums">{children || '—'}</dd>
    </div>
  )
}
