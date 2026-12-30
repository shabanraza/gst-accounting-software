import { useRouter } from '@tanstack/react-router'
import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronsUpDownIcon,
  FileBarChartIcon,
} from 'lucide-react'

import { DataList } from '#/components/list-page/data-list.tsx'
import { formatCell, isNumber } from '#/features/reports/report-table.ts'
import { cn } from '#/lib/utils.ts'

import type { ComponentProps, ReactNode } from 'react'
import type { ReportRow } from '#/features/reports/report-engine.ts'
import type { ReportColumn } from '#/features/reports/report-specs.ts'

export type ReportSort = { by: string; dir: 'asc' | 'desc' }

const MAIN_FIGURES = [
  'profit',
  'total',
  'amount',
  'quantityIn',
  'quantityOut',
  'value',
]
const SIDE_FIGURES = [
  'balance',
  'margin',
  'closing',
  'quantity',
  'purchaseAmount',
]
const NAMES = ['partyName', 'itemName', 'name', 'category', 'mode', 'hsn']

function toneClass(column: ReportColumn, value: string | null | undefined) {
  if (!Number(value)) return undefined
  if (column.tone === 'signed') {
    return Number(value) < 0 ? 'text-destructive' : 'text-money-in'
  }
  if (column.tone === 'money-in') return 'text-money-in'
  if (column.tone === 'money-out') return 'text-money-out'
  return undefined
}

function Cell({ column, row }: { column: ReportColumn; row: ReportRow }) {
  const value = row[column.id]
  // One side of an in/out pair is always zero; a blank reads faster.
  const blank =
    (column.tone === 'money-in' || column.tone === 'money-out') &&
    !Number(value)
  return (
    <span className={toneClass(column, value)}>
      {blank ? '' : formatCell(column.kind, value)}
    </span>
  )
}

/** One row on a phone: the name, what it is, and the figure that matters. */
function cardFor(columns: Array<ReportColumn>, row: ReportRow) {
  const byId = new Map(columns.map((column) => [column.id, column]))
  const title =
    NAMES.map((id) => byId.get(id)).find(
      (column) => column && row[column.id],
    ) ?? columns[0]
  const figures = columns.filter(
    (column) => isNumber(column.kind) && Number(row[column.id]),
  )
  const main =
    figures.find((column) => column.tone && column.tone !== 'signed') ??
    MAIN_FIGURES.map((id) => figures.find((column) => column.id === id)).find(
      Boolean,
    ) ??
    figures.find((column) => column.kind === 'money') ??
    figures.at(0)
  const note = SIDE_FIGURES.map((id) =>
    figures.find(
      (column) => column.id === id && column !== main && column !== title,
    ),
  ).find(Boolean)
  const detail = columns
    .filter((column) => column !== title && !isNumber(column.kind))
    .map((column) => formatCell(column.kind, row[column.id]))
    .filter(Boolean)
  return {
    title: formatCell(title.kind, row[title.id]) || 'Not named',
    subtitle: detail.join(' · '),
    amount: main ? <Cell column={main} row={row} /> : formatCell('money', '0'),
    amountNote: note
      ? `${note.label} ${formatCell(note.kind, row[note.id])}`
      : undefined,
  }
}

type ReportListProps = {
  columns: Array<ReportColumn>
  rows: Array<ReportRow>
  totals?: ReportRow
  sort?: ReportSort
  onSort?: (sort: ReportSort) => void
  hrefFor?: (row: ReportRow) => string | null
  emptyTitle?: string
  emptyAction?: ReactNode
} & Pick<
  ComponentProps<typeof DataList>,
  | 'loading'
  | 'error'
  | 'onRetry'
  | 'onClearFilters'
  | 'hasMore'
  | 'loadingMore'
  | 'onLoadMore'
>

/** The table under every report, from its column descriptions. */
export function ReportList({
  columns,
  rows,
  totals,
  sort,
  onSort,
  hrefFor,
  emptyTitle = 'Nothing in this period',
  emptyAction,
  ...state
}: ReportListProps) {
  const router = useRouter()
  const opens = hrefFor && rows.some((row) => hrefFor(row))

  return (
    <DataList<ReportRow>
      card={(row) => cardFor(columns, row)}
      columns={columns.map((column, index) => {
        const numeric = isNumber(column.kind)
        const active = sort?.by === column.id
        const Arrow = !active
          ? ChevronsUpDownIcon
          : sort.dir === 'asc'
            ? ArrowUpIcon
            : ArrowDownIcon
        const total = formatCell(column.kind, totals?.[column.id])
        return {
          id: column.id,
          align: numeric ? 'right' : undefined,
          hideBelow: column.hideBelow,
          className: cn(
            numeric && 'tabular-nums',
            column.kind === 'text' && 'max-w-56 truncate',
          ),
          sorted: active
            ? sort.dir === 'asc'
              ? 'ascending'
              : 'descending'
            : undefined,
          header: onSort ? (
            <button
              className={cn(
                'inline-flex items-center gap-1 rounded-sm whitespace-nowrap outline-none hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring/30',
                active && 'text-foreground',
              )}
              onClick={() =>
                onSort({
                  by: column.id,
                  dir: active
                    ? sort.dir === 'asc'
                      ? 'desc'
                      : 'asc'
                    : numeric || column.kind === 'date'
                      ? 'desc'
                      : 'asc',
                })
              }
              type="button"
            >
              {column.label}
              <Arrow className={cn('size-3', !active && 'opacity-40')} />
            </button>
          ) : (
            column.label
          ),
          cell: (row) => <Cell column={column} row={row} />,
          footer: totals ? total || (index === 0 ? 'Total' : '') : undefined,
        }
      })}
      empty={{
        title: emptyTitle,
        icon: FileBarChartIcon,
        action: emptyAction,
      }}
      onOpen={
        opens
          ? (row) => {
              const href = hrefFor(row)
              if (href) router.history.push(href)
            }
          : undefined
      }
      rowKey={(row) => row.id ?? ''}
      rowLabel={(row) => String(cardFor(columns, row).title)}
      rows={rows}
      {...state}
    />
  )
}
