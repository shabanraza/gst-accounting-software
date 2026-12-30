import { skipToken, useQuery } from '@tanstack/react-query'
import Decimal from 'decimal.js'

import { ListToolbar } from '#/components/list-page/list-toolbar.tsx'
import { PeriodFilter } from '#/components/list-page/period-filter.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { AGEING_BUCKET_DISPLAY_LABEL } from '#/features/accounting/ageing-service.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { ReportFrame } from '#/features/reports/components/report-frame.tsx'
import { ReportList } from '#/features/reports/components/report-list.tsx'
import { sortReportRows } from '#/features/reports/report-csv.ts'
import {
  periodRange,
  periodSearch,
  searchPeriod,
} from '#/features/reports/report-search.ts'
import { formatCell, isNumber } from '#/features/reports/report-table.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { indiaCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { periodLabel } from '#/lib/list-period.ts'

import type { SummaryFigure } from '#/components/list-page/summary-strip.tsx'
import type { AgeingReport } from '#/features/accounting/ageing-service.ts'
import type { ReportSearchChange } from '#/features/reports/components/table-report.tsx'
import type {
  AccountsReportId,
  CatalogReport,
} from '#/features/reports/report-catalog.ts'
import type { ReportRow } from '#/features/reports/report-engine.ts'
import type { ReportSearch } from '#/features/reports/report-search.ts'
import type { ReportColumn } from '#/features/reports/report-specs.ts'

type Section = { title?: string; rows: Array<ReportRow>; total?: ReportRow }

const NAME: ReportColumn = { id: 'name', label: 'Account', kind: 'text' }
const money = (
  id: string,
  label: string,
  extra: Partial<ReportColumn> = {},
): ReportColumn => ({ id, label, kind: 'money', ...extra })

const COLUMNS: Record<AccountsReportId, Array<ReportColumn>> = {
  'profit-loss': [NAME, money('amount', 'Amount')],
  'balance-sheet': [NAME, money('amount', 'Amount')],
  'trial-balance': [
    NAME,
    { id: 'type', label: 'Type', kind: 'text', hideBelow: 'lg' },
    money('debit', 'Debit'),
    money('credit', 'Credit'),
  ],
  'ledger-entries': [
    { id: 'date', label: 'Date', kind: 'date' },
    { id: 'name', label: 'Narration', kind: 'text' },
    { id: 'type', label: 'Type', kind: 'text' },
    money('debit', 'Debit'),
    money('credit', 'Credit'),
  ],
  'late-payments': [
    { id: 'partyName', label: 'Party', kind: 'text' },
    { id: 'number', label: 'Bill no.', kind: 'text' },
    { id: 'dueDate', label: 'Due date', kind: 'date' },
    { id: 'daysLate', label: 'Days late', kind: 'count' },
    { id: 'age', label: 'Age', kind: 'text', hideBelow: 'lg' },
    money('amount', 'Balance due'),
  ],
}

/** "purchase_return" reads "Purchase return". */
function words(value: string) {
  const text = value.replaceAll('_', ' ')
  return text.charAt(0).toUpperCase() + text.slice(1)
}

const accountRows = (
  rows: Array<{ accountId: string; name: string; amount: string }>,
): Array<ReportRow> =>
  rows
    .filter((row) => Number(row.amount) !== 0)
    .map((row) => ({ id: row.accountId, name: row.name, amount: row.amount }))

function sumOf(rows: Array<ReportRow>, id: string) {
  return rows
    .reduce((sum, row) => sum.plus(row[id] || 0), new Decimal(0))
    .toFixed(2)
}

const ageingRows = (report: AgeingReport): Array<ReportRow> =>
  report.rows.map((row) => ({
    id: `${row.partyId}:${row.documentNumber}`,
    partyName: row.partyName,
    number: row.documentNumber,
    dueDate: row.dueDate,
    daysLate: String(row.daysPastDue),
    age: AGEING_BUCKET_DISPLAY_LABEL[row.bucket],
    amount: row.outstandingAmount,
  }))

function useSections(
  id: AccountsReportId,
  dates: { startDate?: string; endDate?: string },
): {
  sections: Array<Section> | undefined
  figures: Array<SummaryFigure>
  error: unknown
  refetch: () => void
} {
  const trpc = useTRPC()
  const { companyId, company, isReady } = useWorkspace()
  const ready = companyId && isReady ? { companyId } : null
  const dated = ready ? { ...ready, ...dates } : skipToken
  const profitLoss = useQuery({
    ...trpc.reports.profitAndLoss.queryOptions(dated),
    enabled: id === 'profit-loss',
  })
  const balanceSheet = useQuery({
    ...trpc.reports.balanceSheet.queryOptions(dated),
    enabled: id === 'balance-sheet',
  })
  const trial = useQuery({
    ...trpc.reports.trialBalance.queryOptions(dated),
    enabled: id === 'trial-balance',
  })
  const entries = useQuery({
    ...trpc.reports.dayBook.queryOptions(
      ready
        ? {
            ...ready,
            companyStateCode: company?.stateCode ?? '27',
            periodStart: dates.startDate ?? '1900-01-01',
            periodEnd: dates.endDate ?? '2999-12-31',
          }
        : skipToken,
    ),
    enabled: id === 'ledger-entries',
  })
  const receivables = useQuery({
    ...trpc.reports.receivablesAgeing.queryOptions(ready ?? skipToken),
    enabled: id === 'late-payments',
  })
  const payables = useQuery({
    ...trpc.reports.payablesAgeing.queryOptions(ready ?? skipToken),
    enabled: id === 'late-payments',
  })

  const state = (
    queries: Array<{ error: unknown; refetch: () => unknown }>,
  ) => ({
    error: queries.find((query) => query.error)?.error,
    refetch: () => {
      for (const query of queries) void query.refetch()
    },
  })
  switch (id) {
    case 'profit-loss': {
      const { data } = profitLoss
      if (!data) {
        return { sections: undefined, figures: [], ...state([profitLoss]) }
      }
      return {
        sections: [
          {
            title: 'Income',
            rows: accountRows(data.incomeRows),
            total: { amount: data.totalIncome },
          },
          {
            title: 'Expenses',
            rows: accountRows(data.expenseRows),
            total: { amount: data.totalExpense },
          },
        ],
        figures: [
          { label: 'Income', value: formatInr(data.totalIncome) },
          { label: 'Expenses', value: formatInr(data.totalExpense) },
          {
            label: Number(data.netProfit) < 0 ? 'Net loss' : 'Net profit',
            value: formatInr(new Decimal(data.netProfit).abs().toFixed(2)),
            tone: Number(data.netProfit) < 0 ? 'alert' : 'money-in',
          },
        ],
        ...state([profitLoss]),
      }
    }
    case 'balance-sheet': {
      const { data } = balanceSheet
      if (!data) {
        return { sections: undefined, figures: [], ...state([balanceSheet]) }
      }
      const equity = new Decimal(data.totalEquity)
        .plus(data.netProfit)
        .toFixed(2)
      return {
        sections: [
          {
            title: 'Assets',
            rows: accountRows(data.assetRows),
            total: { amount: data.totalAssets },
          },
          {
            title: 'Liabilities',
            rows: accountRows(data.liabilityRows),
            total: { amount: data.totalLiabilities },
          },
          {
            title: 'Capital',
            rows: [
              ...accountRows(data.equityRows),
              { id: 'profit', name: 'Net profit', amount: data.netProfit },
            ],
            total: { amount: equity },
          },
        ],
        figures: [
          { label: 'Assets', value: formatInr(data.totalAssets) },
          { label: 'Liabilities', value: formatInr(data.totalLiabilities) },
          { label: 'Capital', value: formatInr(equity) },
        ],
        ...state([balanceSheet]),
      }
    }
    case 'trial-balance': {
      const used = trial.data?.filter(
        (row) => Number(row.debit) !== 0 || Number(row.credit) !== 0,
      )
      const rows = used?.map((row) => ({
        id: row.id,
        name: row.name,
        type: words(row.accountType),
        debit: row.debit,
        credit: row.credit,
      }))
      return {
        sections: rows && [
          {
            rows,
            total: {
              debit: sumOf(rows, 'debit'),
              credit: sumOf(rows, 'credit'),
            },
          },
        ],
        figures: [],
        ...state([trial]),
      }
    }
    case 'ledger-entries': {
      const rows = entries.data?.entries.map((entry) => ({
        id: entry.entryId,
        date: entry.entryDate,
        name: entry.narration,
        type: words(entry.voucherType),
        debit: entry.totalDebit,
        credit: entry.totalCredit,
      }))
      return {
        sections: rows && [
          {
            rows,
            total: {
              debit: sumOf(rows, 'debit'),
              credit: sumOf(rows, 'credit'),
            },
          },
        ],
        figures: [],
        ...state([entries]),
      }
    }
    case 'late-payments': {
      const get = receivables.data && ageingRows(receivables.data)
      const give = payables.data && ageingRows(payables.data)
      if (!get || !give) {
        return {
          sections: undefined,
          figures: [],
          ...state([receivables, payables]),
        }
      }
      const late = (rows: Array<ReportRow>) =>
        sumOf(
          rows.filter((row) => Number(row.daysLate) > 0),
          'amount',
        )
      return {
        sections: [
          {
            title: "You'll get",
            rows: get,
            total: { amount: sumOf(get, 'amount') },
          },
          {
            title: "You'll give",
            rows: give,
            total: { amount: sumOf(give, 'amount') },
          },
        ],
        figures: [
          { label: "You'll get", value: formatInr(sumOf(get, 'amount')) },
          {
            label: 'Late from customers',
            value: formatInr(late(get)),
            tone: 'alert',
          },
          { label: "You'll give", value: formatInr(sumOf(give, 'amount')) },
          {
            label: 'Late to suppliers',
            value: formatInr(late(give)),
            tone: 'alert',
          },
        ],
        ...state([receivables, payables]),
      }
    }
  }
}

/** Statements that come whole: accounts, ledger entries and late payments. */
export function AccountsReport({
  report,
  id,
  search,
  onChange,
}: {
  report: CatalogReport
  id: AccountsReportId
  search: ReportSearch
  onChange: ReportSearchChange
}) {
  const today = indiaCalendarDate()
  const asOn = id === 'balance-sheet' || id === 'trial-balance'
  const period = searchPeriod(
    search,
    asOn ? 'today' : id === 'ledger-entries' ? 'this_month' : 'this_fy',
  )
  const range = periodRange(period, today)
  // A balance counts everything up to its date, whichever period is chosen.
  const endDate = asOn && range.to && range.to > today ? today : range.to
  const { sections, figures, error, refetch } = useSections(id, {
    startDate: asOn ? undefined : range.from,
    endDate,
  })
  const columns = COLUMNS[id]
  const sortColumn = columns.find((column) => column.id === search.sort)
  const sortable = id === 'late-payments' || id === 'ledger-entries'
  const sort = sortColumn
    ? { by: sortColumn.id, dir: search.dir ?? ('asc' as const) }
    : id === 'late-payments'
      ? { by: 'daysLate', dir: 'desc' as const }
      : { by: 'date', dir: 'desc' as const }
  const term = (search.q ?? '').trim().toLowerCase()
  const searchable = sortable || id === 'trial-balance'
  const shown = sections?.map((section) => {
    const matching =
      term && searchable
        ? section.rows.filter((row) =>
            columns.some(
              (column) =>
                !isNumber(column.kind) &&
                row[column.id]?.toLowerCase().includes(term),
            ),
          )
        : section.rows
    return {
      ...section,
      rows: sortable
        ? sortReportRows(matching, (row) => row[sort.by] ?? null, sort.dir)
        : matching,
      total:
        section.total &&
        Object.fromEntries(
          Object.keys(section.total).map((key) => [key, sumOf(matching, key)]),
        ),
    }
  })

  // On screen the net profit is in the strip; a file or page needs it too.
  const netProfit = figures.find((figure) => figure.label.startsWith('Net'))
  const summary: Array<Section> =
    netProfit && sections
      ? [
          {
            rows: [],
            total: {
              name: netProfit.label,
              amount: new Decimal(sections[0].total?.amount ?? 0)
                .minus(sections[1].total?.amount ?? 0)
                .abs()
                .toFixed(2),
            },
          },
        ]
      : []

  const periodText =
    id === 'late-payments' || asOn
      ? `As on ${formatCell('date', endDate ?? today)}`
      : period.preset === 'all'
        ? periodLabel(period, today)
        : periodLabel(
            { preset: 'custom', startDate: range.from, endDate: range.to },
            today,
          )
  const list = (section: Section | undefined) => (
    <ReportList
      columns={columns}
      emptyTitle={
        id === 'late-payments' ? 'No bills are pending' : 'Nothing to show'
      }
      error={error}
      loading={!section && !error}
      onClearFilters={
        term && searchable ? () => onChange({ q: undefined }) : undefined
      }
      onRetry={refetch}
      onSort={
        sortable
          ? (next) => onChange({ sort: next.by, dir: next.dir })
          : undefined
      }
      rows={section?.rows ?? []}
      sort={sortable ? sort : undefined}
      totals={section?.total}
    />
  )

  return (
    <ReportFrame
      load={
        shown?.some((section) => section.rows.length > 0)
          ? async () => ({ columns, sections: [...shown, ...summary] })
          : undefined
      }
      period={periodText}
      report={report}
    >
      {id === 'late-payments' && !searchable ? null : (
        <ListToolbar
          onSearchChange={
            searchable ? (q) => onChange({ q: q || undefined }) : undefined
          }
          search={search.q ?? ''}
        >
          {id === 'late-payments' ? null : (
            <PeriodFilter
              onChange={(next) => onChange(periodSearch(next))}
              today={today}
              value={period}
            />
          )}
          {asOn ? (
            <span className="text-sm text-muted-foreground">{periodText}</span>
          ) : null}
        </ListToolbar>
      )}
      {figures.length > 0 ? <SummaryStrip figures={figures} /> : null}
      {shown
        ? shown.map((section, index) => (
            <section
              className="flex min-w-0 flex-col gap-2"
              key={section.title ?? index}
            >
              {section.title ? (
                <h2 className="flex items-baseline justify-between gap-2 text-sm font-semibold">
                  {section.title}
                  <span className="tabular-nums md:hidden">
                    {formatCell('money', section.total?.amount)}
                  </span>
                </h2>
              ) : null}
              {list(section)}
            </section>
          ))
        : list(undefined)}
    </ReportFrame>
  )
}
