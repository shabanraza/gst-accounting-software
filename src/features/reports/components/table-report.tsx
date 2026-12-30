import * as React from 'react'
import {
  keepPreviousData,
  skipToken,
  useInfiniteQuery,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { ArrowDownUpIcon, PackageSearchIcon } from 'lucide-react'

import { ListToolbar } from '#/components/list-page/list-toolbar.tsx'
import { PeriodFilter } from '#/components/list-page/period-filter.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { MasterLookup } from '#/features/app-shell/components/master-lookup.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { ReportFrame } from '#/features/reports/components/report-frame.tsx'
import { ReportList } from '#/features/reports/components/report-list.tsx'
import {
  DEFAULT_REPORT_LIMIT,
  MAX_REPORT_LIMIT,
} from '#/features/reports/report-engine.ts'
import {
  periodRange,
  periodSearch,
  rowHref,
  searchPeriod,
} from '#/features/reports/report-search.ts'
import { KIND_LABELS, reportSpec } from '#/features/reports/report-specs.ts'
import { formatCell, isNumber } from '#/features/reports/report-table.ts'
import { useDebouncedValue } from '#/hooks/use-debounced-value.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { indiaCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { periodLabel } from '#/lib/list-period.ts'

import type { ReactNode } from 'react'
import type { SummaryFigure } from '#/components/list-page/summary-strip.tsx'
import type { CatalogReport } from '#/features/reports/report-catalog.ts'
import type { ReportRow } from '#/features/reports/report-engine.ts'
import type { ReportSearch } from '#/features/reports/report-search.ts'
import type {
  CellKind,
  ReportFilter,
  ReportId,
} from '#/features/reports/report-specs.ts'

export type ReportSearchChange = (change: Partial<ReportSearch>) => void

const ALL = '__all__'

function sortWords(kind: CellKind, dir: 'asc' | 'desc') {
  if (kind === 'date') return dir === 'asc' ? 'oldest first' : 'newest first'
  if (isNumber(kind)) return dir === 'asc' ? 'low to high' : 'high to low'
  return dir === 'asc' ? 'A to Z' : 'Z to A'
}

function FilterSelect({
  label,
  all,
  value,
  options,
  onChange,
}: {
  label: string
  all: string
  value: string | undefined
  options: Array<{ value: string; label: string }>
  onChange: (value: string | undefined) => void
}) {
  return (
    <Select
      onValueChange={(next) => onChange(next === ALL ? undefined : next)}
      value={value ?? ALL}
    >
      <SelectTrigger aria-label={label} className="max-w-48">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={ALL}>{all}</SelectItem>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

/** The filters a report has, each filled from the company's own lists. */
function useReportFilters(
  report: ReportId,
  search: ReportSearch,
  onChange: ReportSearchChange,
) {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const spec = reportSpec(report)
  const has = (filter: ReportFilter) => spec.filters?.includes(filter) ?? false
  const company = companyId && isReady ? { companyId } : skipToken
  const isExpense = report === 'expense-register'

  const parties = useQuery({
    ...trpc.parties.list.queryOptions(company),
    enabled: has('party'),
  })
  const items = useQuery({
    ...trpc.inventory.listItems.queryOptions(company),
    enabled: has('item') || (has('category') && !isExpense),
  })
  const accounts = useQuery({
    ...trpc.cashBank.accounts.queryOptions(company),
    enabled: has('account'),
  })
  const expenseCategories = useQuery({
    ...trpc.reportCentre.run.queryOptions(
      companyId && isReady
        ? {
            companyId,
            report: 'expense-by-category',
            sort: 'category',
            dir: 'asc',
          }
        : skipToken,
    ),
    enabled: isExpense,
  })

  const partyName = parties.data?.find((row) => row.id === search.party)?.name
  const itemName = items.data?.find((row) => row.id === search.item)?.name
  const accountRows = accounts.data ?? []
  const categories = isExpense
    ? (expenseCategories.data?.rows ?? []).map((row) => row.id ?? '')
    : [
        ...new Set(
          (items.data ?? []).map((item) => item.itemGroup || 'No category'),
        ),
      ].sort((left, right) => left.localeCompare(right))
  // A category from a shared link shows even when nothing uses it now.
  if (search.category && !categories.includes(search.category)) {
    categories.push(search.category)
  }

  const itemPicker = has('item') ? (
    <MasterLookup
      aria-label="Item"
      className="w-full max-w-56 sm:w-56"
      onValueChange={(value) => onChange({ item: value || undefined })}
      options={[
        ...(spec.requires === 'item'
          ? []
          : [{ value: '', label: 'All items' }]),
        ...(items.data ?? []).map((item) => ({
          value: item.id,
          label: item.name,
        })),
      ]}
      placeholder="Choose an item"
      searchPlaceholder="Search items"
      title="Item"
      value={search.item ?? ''}
    />
  ) : null

  const controls: ReactNode = (
    <>
      {itemPicker}
      {has('party') ? (
        <MasterLookup
          aria-label="Party"
          className="w-full max-w-56 sm:w-48"
          onValueChange={(value) => onChange({ party: value || undefined })}
          options={[
            { value: '', label: 'All parties' },
            ...(parties.data ?? []).map((party) => ({
              value: party.id,
              label: party.name,
            })),
          ]}
          searchPlaceholder="Search parties"
          title="Party"
          value={search.party ?? ''}
        />
      ) : null}
      {has('kind') ? (
        <FilterSelect
          all="All types"
          label="Type"
          onChange={(type) => onChange({ type })}
          options={(spec.kinds ?? []).map((kind) => ({
            value: kind,
            label: KIND_LABELS[kind] ?? kind,
          }))}
          value={search.type}
        />
      ) : null}
      {has('category') && categories.length > 0 ? (
        <FilterSelect
          all="All categories"
          label="Category"
          onChange={(category) => onChange({ category })}
          options={categories.map((name) => ({ value: name, label: name }))}
          value={search.category}
        />
      ) : null}
      {has('account') ? (
        <FilterSelect
          all="Cash and all banks"
          label="Account"
          onChange={(account) => onChange({ account })}
          options={accountRows.map((account) => ({
            value: account.ledgerAccountId,
            label: account.name,
          }))}
          value={search.account}
        />
      ) : null}
    </>
  )
  const names = [
    partyName,
    itemName,
    has('kind') && search.type ? KIND_LABELS[search.type] : undefined,
    has('category') ? search.category : undefined,
    accountRows.find((row) => row.ledgerAccountId === search.account)?.name,
  ].filter(Boolean)
  return { controls, itemPicker, names }
}

/** Any report the engine runs, with its filters kept in the address. */
export function TableReport({
  report,
  id,
  search,
  onChange,
}: {
  report: CatalogReport
  id: ReportId
  search: ReportSearch
  onChange: ReportSearchChange
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, isReady } = useWorkspace()
  const spec = reportSpec(id)
  const today = indiaCalendarDate()
  const period = searchPeriod(search, spec.period ?? 'all')
  const range = periodRange(
    spec.period === null ? { preset: 'all' } : period,
    today,
  )
  const filters = useReportFilters(id, search, onChange)

  const [text, setText] = React.useState(search.q ?? '')
  const settledText = useDebouncedValue(text).trim()
  React.useEffect(() => {
    if (settledText !== (search.q ?? '')) {
      onChange({ q: settledText || undefined })
    }
    // Typing drives the address, not the other way round.
  }, [settledText])

  const sort =
    search.sort && spec.columns.some((column) => column.id === search.sort)
      ? { by: search.sort, dir: search.dir ?? ('asc' as const) }
      : spec.sort
  const ready = Boolean(companyId && isReady)
  const waitsForItem = spec.requires === 'item' && !search.item
  const has = (filter: ReportFilter) => spec.filters?.includes(filter) ?? false
  const input = {
    companyId: companyId ?? '',
    report: id,
    ...range,
    partyId: has('party') ? search.party : undefined,
    itemId: has('item') ? search.item : undefined,
    category: has('category') ? search.category : undefined,
    kind: has('kind') ? search.type : undefined,
    accountId: has('account') ? search.account : undefined,
    search: search.q,
    sort: sort.by,
    dir: sort.dir,
  }
  const fetchPage = (offset: number, limit: number) =>
    queryClient.fetchQuery(
      trpc.reportCentre.run.queryOptions({ ...input, offset, limit }),
    )
  const query = useInfiniteQuery({
    queryKey: ['report', input],
    queryFn: ({ pageParam }) => fetchPage(pageParam, DEFAULT_REPORT_LIMIT),
    initialPageParam: 0,
    getNextPageParam: (last, pages) => {
      const shown = pages.reduce((sum, page) => sum + page.rows.length, 0)
      return shown < last.rowCount && last.rows.length > 0 ? shown : undefined
    },
    enabled: ready && !waitsForItem,
    placeholderData: keepPreviousData,
  })
  const modes = useQuery({
    ...trpc.reportCentre.run.queryOptions(
      ready
        ? {
            companyId: input.companyId,
            report: 'payment-modes',
            ...range,
            partyId: input.partyId,
          }
        : skipToken,
    ),
    enabled: id === 'day-book',
  })

  const pages = query.data?.pages ?? []
  const first = pages.at(0)
  const rows = pages.flatMap((page) => page.rows)
  const totals = first?.totals
  const totalColumns = spec.columns.filter((column) => column.total)
  const filtered = Boolean(
    search.q ||
    input.partyId ||
    (input.itemId && !spec.requires) ||
    input.category ||
    input.kind ||
    input.accountId,
  )
  const clear = () => {
    setText('')
    onChange({
      q: undefined,
      party: undefined,
      item: spec.requires ? search.item : undefined,
      category: undefined,
      type: undefined,
      account: undefined,
    })
  }

  const figures: Array<SummaryFigure> = []
  if (spec.opening && first) {
    const opening = Number(first.opening ?? 0)
    const closing =
      opening + Number(totals?.moneyIn ?? 0) - Number(totals?.moneyOut ?? 0)
    figures.push(
      { label: 'Opening balance', value: formatInr(opening) },
      {
        label: 'Money in',
        value: formatInr(totals?.moneyIn ?? 0),
        tone: 'money-in',
      },
      {
        label: 'Money out',
        value: formatInr(totals?.moneyOut ?? 0),
        tone: 'money-out',
      },
      { label: 'Closing balance', value: formatInr(closing) },
    )
  }
  const received = (modes.data?.rows ?? []).filter((row) => Number(row.moneyIn))
  if (id === 'day-book') {
    for (const row of received) {
      figures.push({
        label: `${formatCell('kind', row.mode)} received`,
        value: formatInr(row.moneyIn ?? 0),
        tone: 'money-in',
      })
    }
  }

  const periodText =
    spec.period === null
      ? `As on ${formatCell('date', today)}`
      : period.preset === 'all'
        ? periodLabel(period, today)
        : periodLabel(
            { preset: 'custom', startDate: range.from, endDate: range.to },
            today,
          )

  async function load() {
    const all: Array<ReportRow> = []
    let rowCount = 0
    do {
      const page = await fetchPage(all.length, MAX_REPORT_LIMIT)
      if (page.rows.length === 0) break
      all.push(...page.rows)
      rowCount = page.rowCount
    } while (all.length < rowCount)
    return {
      columns: spec.columns,
      sections: [
        { rows: all, total: totalColumns.length > 0 ? totals : undefined },
      ],
    }
  }

  return (
    <ReportFrame
      load={rows.length > 0 ? load : undefined}
      period={[periodText, ...filters.names].join(', ')}
      report={report}
    >
      <ListToolbar
        onSearchChange={spec.search.length > 0 ? setText : undefined}
        search={text}
      >
        {spec.period === null ? null : (
          <PeriodFilter
            onChange={(next) => onChange(periodSearch(next))}
            today={today}
            value={period}
          />
        )}
        {filters.controls}
      </ListToolbar>
      {waitsForItem ? (
        <div className="rounded-lg border bg-card">
          <Empty className="py-12">
            <EmptyHeader>
              <EmptyMedia variant="icon">
                <PackageSearchIcon />
              </EmptyMedia>
              <EmptyTitle>Choose an item to see its history</EmptyTitle>
            </EmptyHeader>
            <EmptyContent>{filters.itemPicker}</EmptyContent>
          </Empty>
        </div>
      ) : (
        <>
          {figures.length > 0 ? <SummaryStrip figures={figures} /> : null}
          {totals && rows.length > 0 && !spec.opening ? (
            <div className="md:hidden">
              <SummaryStrip
                figures={totalColumns
                  .filter((column) => Number(totals[column.id]))
                  .slice(0, 4)
                  .map((column) => ({
                    label: column.label,
                    value: formatCell(column.kind, totals[column.id]),
                  }))}
              />
            </div>
          ) : null}
          {rows.length > 1 ? (
            <Select
              onValueChange={(value) => {
                const [by, dir] = value.split(':')
                onChange({ sort: by, dir: dir === 'asc' ? 'asc' : 'desc' })
              }}
              value={`${sort.by}:${sort.dir}`}
            >
              <SelectTrigger aria-label="Sort" className="md:hidden">
                <ArrowDownUpIcon className="text-muted-foreground" />
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {spec.columns.flatMap((column) =>
                    (['asc', 'desc'] as const).map((dir) => (
                      <SelectItem
                        key={`${column.id}:${dir}`}
                        value={`${column.id}:${dir}`}
                      >
                        {column.label}, {sortWords(column.kind, dir)}
                      </SelectItem>
                    )),
                  )}
                </SelectGroup>
              </SelectContent>
            </Select>
          ) : null}
          <ReportList
            columns={spec.columns}
            emptyTitle={
              spec.period === null
                ? 'Nothing to show'
                : 'Nothing in this period'
            }
            error={query.error}
            hasMore={query.hasNextPage}
            hrefFor={(row) => rowHref(id, row, search)}
            loading={query.isPending}
            loadingMore={query.isFetchingNextPage}
            onClearFilters={filtered ? clear : undefined}
            onLoadMore={() => void query.fetchNextPage()}
            onRetry={() => void query.refetch()}
            onSort={(next) => onChange({ sort: next.by, dir: next.dir })}
            rows={rows}
            sort={sort}
            totals={totalColumns.length > 0 ? totals : undefined}
          />
        </>
      )}
    </ReportFrame>
  )
}
