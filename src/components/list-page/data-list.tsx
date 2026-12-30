import type { ReactNode } from 'react'
import { RotateCwIcon, SearchXIcon, TriangleAlertIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { RowMenu } from '#/components/list-page/row-menu.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { useIsMobile } from '#/hooks/use-mobile.ts'
import { cn } from '#/lib/utils.ts'

export type ListColumn<T> = {
  id: string
  header: ReactNode
  cell: (row: T) => ReactNode
  align?: 'right'
  /** Drops the column on narrower desktops, so the table never scrolls. */
  hideBelow?: 'lg' | 'xl'
  className?: string
  /** Total under the column, over the whole filter and not only these rows. */
  footer?: ReactNode
  /** Set on a column that sorts the list, for screen readers. */
  sorted?: 'ascending' | 'descending'
}

/** One row as a card on a phone. */
export type ListCard = {
  title: ReactNode
  subtitle?: ReactNode
  amount?: ReactNode
  amountNote?: ReactNode
  status?: ReactNode
}

type DataListProps<T> = {
  rows: Array<T>
  columns: Array<ListColumn<T>>
  rowKey: (row: T) => string
  /** Names the row for screen readers and the "⋯" menu, such as "INV-12". */
  rowLabel: (row: T) => string
  card: (row: T) => ListCard
  /** Opens the record; makes the whole row clickable. */
  onOpen?: (row: T) => void
  actions?: (row: T) => RowActions
  /** One button that matters most for the row, such as "Create invoice". */
  quickAction?: (row: T) => ReactNode
  rowClassName?: (row: T) => string | undefined
  loading?: boolean
  error?: unknown
  onRetry?: () => void
  empty: { title: string; icon: LucideIcon; action?: ReactNode }
  /** Set when a search or filter is on, so no rows means "no match". */
  onClearFilters?: () => void
  hasMore?: boolean
  loadingMore?: boolean
  onLoadMore?: () => void
}

const hideClass = {
  lg: 'hidden lg:table-cell',
  xl: 'hidden xl:table-cell',
}

function columnClass<T>(column: ListColumn<T>) {
  return cn(
    'px-3 first:pl-4 last:pr-4',
    column.align === 'right' && 'text-right',
    column.hideBelow && hideClass[column.hideBelow],
    column.className,
  )
}

/** The centred icon and line shown when a list has nothing to show. */
export function ListMessage({
  icon: Icon,
  title,
  description,
  action,
}: {
  icon: LucideIcon
  title: string
  description?: string
  action?: ReactNode
}) {
  return (
    <Empty className="py-12">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
        {description ? (
          <EmptyDescription>{description}</EmptyDescription>
        ) : null}
      </EmptyHeader>
      {action ? <EmptyContent>{action}</EmptyContent> : null}
    </Empty>
  )
}

/**
 * The table every list page uses: hairline rows, the whole row opens the
 * record, "⋯" holds the rest, and rows become cards on a phone. It also owns
 * the loading, error, empty and no-match states.
 */
export function DataList<T>(props: DataListProps<T>) {
  const {
    rows,
    columns,
    rowKey,
    rowLabel,
    card,
    onOpen,
    actions,
    quickAction,
    rowClassName,
    loading,
    error,
    onRetry,
    empty,
    onClearFilters,
    hasMore,
    loadingMore,
    onLoadMore,
  } = props
  const isMobile = useIsMobile()

  let body: ReactNode
  if (loading) {
    body = (
      <div aria-label="Loading" className="flex flex-col" role="status">
        {Array.from({ length: 6 }, (_, index) => (
          <div
            className="flex items-center gap-4 border-b px-4 py-3.5 last:border-0"
            key={index}
          >
            <Skeleton className="h-4 w-24" />
            <Skeleton className="h-4 flex-1" />
            <Skeleton className="h-4 w-20" />
          </div>
        ))}
      </div>
    )
  } else if (error && rows.length === 0) {
    body = (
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
    )
  } else if (rows.length === 0 && onClearFilters) {
    body = (
      <ListMessage
        action={
          <Button onClick={onClearFilters} type="button" variant="outline">
            Clear filters
          </Button>
        }
        icon={SearchXIcon}
        title="Nothing matches"
      />
    )
  } else if (rows.length === 0) {
    body = (
      <ListMessage action={empty.action} icon={empty.icon} title={empty.title} />
    )
  } else if (isMobile) {
    body = (
      <ul className="flex flex-col">
        {rows.map((row) => {
          const content = card(row)
          const inner = (
            <>
              <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                <span className="truncate text-sm font-medium">
                  {content.title}
                </span>
                {content.subtitle ? (
                  <span className="truncate text-xs text-muted-foreground">
                    {content.subtitle}
                  </span>
                ) : null}
                {content.status ? (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {content.status}
                  </span>
                ) : null}
              </span>
              <span className="flex shrink-0 flex-col items-end gap-0.5">
                <span className="text-sm font-medium tabular-nums">
                  {content.amount}
                </span>
                {content.amountNote ? (
                  <span className="text-xs text-muted-foreground tabular-nums">
                    {content.amountNote}
                  </span>
                ) : null}
              </span>
            </>
          )
          const quick = quickAction?.(row)
          return (
            <li
              className={cn(
                'flex flex-col border-b last:border-0',
                rowClassName?.(row),
              )}
              key={rowKey(row)}
            >
              <div className="flex items-start gap-1 pr-2">
                {onOpen ? (
                  <button
                    className="flex min-w-0 flex-1 items-start gap-3 py-3 pr-1 pl-4 text-left outline-none focus-visible:bg-muted active:bg-muted/50"
                    onClick={() => onOpen(row)}
                    type="button"
                  >
                    {inner}
                  </button>
                ) : (
                  <div className="flex min-w-0 flex-1 items-start gap-3 py-3 pr-1 pl-4">
                    {inner}
                  </div>
                )}
                {actions ? (
                  <div className="shrink-0 pt-2">
                    <RowMenu
                      actions={actions(row)}
                      label={`Actions for ${rowLabel(row)}`}
                      size="icon-lg"
                    />
                  </div>
                ) : null}
              </div>
              {quick ? <div className="px-4 pb-3">{quick}</div> : null}
            </li>
          )
        })}
      </ul>
    )
  } else {
    body = (
      <Table>
        <TableHeader className="bg-muted/40">
          <TableRow className="hover:bg-transparent">
            {columns.map((column) => (
              <TableHead
                aria-sort={column.sorted}
                className={cn(
                  columnClass(column),
                  'h-9 text-muted-foreground',
                )}
                key={column.id}
              >
                {column.header}
              </TableHead>
            ))}
            {actions || quickAction ? (
              <TableHead className="w-0">
                <span className="sr-only">Actions</span>
              </TableHead>
            ) : null}
          </TableRow>
        </TableHeader>
        <TableBody>
          {rows.map((row) => (
            <TableRow
              className={cn(onOpen && 'cursor-pointer', rowClassName?.(row))}
              key={rowKey(row)}
              onClick={
                onOpen
                  ? () => {
                      // Selecting text to copy it is not a click.
                      if (window.getSelection()?.toString()) return
                      onOpen(row)
                    }
                  : undefined
              }
            >
              {columns.map((column, index) => (
                <TableCell
                  className={cn(columnClass(column), 'py-2.5 text-sm')}
                  key={column.id}
                >
                  {index === 0 && onOpen ? (
                    <button
                      className="rounded-sm text-left font-medium text-primary outline-none hover:underline focus-visible:ring-2 focus-visible:ring-ring/30"
                      onClick={(event) => {
                        event.stopPropagation()
                        onOpen(row)
                      }}
                      type="button"
                    >
                      {column.cell(row)}
                    </button>
                  ) : (
                    column.cell(row)
                  )}
                </TableCell>
              ))}
              {actions || quickAction ? (
                <TableCell
                  className="cursor-default py-1.5 pr-3 pl-0"
                  onClick={(event) => event.stopPropagation()}
                >
                  <div className="flex items-center justify-end gap-1">
                    {quickAction?.(row)}
                    {actions ? (
                      <RowMenu
                        actions={actions(row)}
                        label={`Actions for ${rowLabel(row)}`}
                      />
                    ) : null}
                  </div>
                </TableCell>
              ) : null}
            </TableRow>
          ))}
        </TableBody>
        {columns.some((column) => column.footer) ? (
          <TableFooter>
            <TableRow className="hover:bg-transparent">
              {columns.map((column) => (
                <TableCell
                  className={cn(
                    columnClass(column),
                    'py-2.5 text-sm font-semibold',
                  )}
                  key={column.id}
                >
                  {column.footer}
                </TableCell>
              ))}
              {actions || quickAction ? <TableCell /> : null}
            </TableRow>
          </TableFooter>
        ) : null}
      </Table>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div
        className="overflow-hidden rounded-lg border bg-card"
        data-slot="data-list"
        data-ui="data"
      >
        {body}
      </div>
      {hasMore && rows.length > 0 ? (
        <div className="flex justify-center">
          <Button
            disabled={loadingMore}
            onClick={onLoadMore}
            type="button"
            variant="outline"
          >
            {loadingMore ? 'Loading…' : 'Show more'}
          </Button>
        </div>
      ) : null}
    </div>
  )
}
