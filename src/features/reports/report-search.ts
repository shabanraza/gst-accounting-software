import { z } from 'zod'

import { reportSpec } from '#/features/reports/report-specs.ts'
import { PERIOD_PRESETS, resolvePeriod } from '#/lib/list-period.ts'

import type { ReportRow } from '#/features/reports/report-engine.ts'
import type { ReportId } from '#/features/reports/report-specs.ts'
import type { ListPeriod, PeriodPreset } from '#/lib/list-period.ts'

const text = z.string().max(200).optional().catch(undefined)
const id = z.string().uuid().optional().catch(undefined)
const day = z.string().date().optional().catch(undefined)

/** Everything a report is filtered by, so its address can be shared. */
export const reportSearchSchema = z.object({
  period: z.enum(PERIOD_PRESETS).optional().catch(undefined),
  from: day,
  to: day,
  party: id,
  item: id,
  category: text,
  type: text,
  account: id,
  q: text,
  sort: text,
  dir: z.enum(['asc', 'desc']).optional().catch(undefined),
})

export type ReportSearch = z.infer<typeof reportSearchSchema>

export function searchPeriod(
  search: ReportSearch,
  fallback: PeriodPreset,
): ListPeriod {
  if (search.period === 'custom' || (!search.period && search.from)) {
    return { preset: 'custom', startDate: search.from, endDate: search.to }
  }
  return { preset: search.period ?? fallback }
}

/** The address for a period; the report's own default is left out of it. */
export function periodSearch(period: ListPeriod): Partial<ReportSearch> {
  return period.preset === 'custom'
    ? { period: 'custom', from: period.startDate, to: period.endDate }
    : { period: period.preset, from: undefined, to: undefined }
}

/** Dates for the query; `from` is never after `to`. */
export function periodRange(period: ListPeriod, today: string) {
  const { startDate, endDate } = resolvePeriod(period, today)
  return { from: startDate, to: endDate }
}

function href(path: string, search: Record<string, string | undefined>) {
  const query = new URLSearchParams(
    Object.entries(search).filter((entry): entry is [string, string] =>
      Boolean(entry[1]),
    ),
  ).toString()
  return query ? `${path}?${query}` : path
}

/** Where a row leads: its document, or the report that explains the figure. */
export function rowHref(
  report: ReportId,
  row: ReportRow,
  search: ReportSearch = {},
): string | null {
  const rowId = row.id ?? ''
  const { period, from, to } = search
  const drill = (target: ReportId, filter: Record<string, string>) =>
    href(`/app/reports/${target}`, {
      ...(reportSpec(target).period === null
        ? {}
        : {
            // Without one, the target would open on its own usual period.
            period: period ?? reportSpec(report).period ?? undefined,
            from,
            to,
          }),
      ...filter,
    })

  switch (report) {
    case 'party-profit':
      return drill('bill-profit', { party: rowId })
    case 'party-sale-purchase':
      return drill('all-transactions', { party: rowId })
    case 'party-balances':
      return drill('all-transactions', { party: rowId, period: 'all' })
    case 'party-by-item':
      return drill('item-by-party', { party: rowId })
    case 'discount-report':
      return drill('all-transactions', { party: rowId })
    case 'item-profit':
    case 'item-by-party':
      // Bill charges are a row of the report but not an item.
      return rowId === 'charges' ? null : drill('item-detail', { item: rowId })
    case 'stock-summary':
    case 'low-stock':
      return drill('item-detail', { item: rowId, period: 'this_fy' })
    case 'category-profit':
      return drill('item-profit', { category: rowId })
    case 'category-sale-purchase':
      return drill('item-by-party', { category: rowId })
    case 'stock-by-category':
      return drill('stock-summary', { category: rowId })
    case 'expense-by-category':
      return drill('expense-register', { category: rowId })
    case 'gst-rate':
    case 'hsn-summary':
    case 'payment-modes':
      return null
  }

  const documentId = row.docId ?? ''
  if (!documentId) return null
  switch (row.kind) {
    case 'sale':
    case 'sale_return':
      return href('/app/sales', { view: documentId })
    case 'purchase':
    case 'purchase_return':
      return href('/app/purchases', { view: documentId })
    case 'receipt':
    case 'payment':
      return `/app/payments/${documentId}/print`
    case 'expense':
      return '/app/expenses'
    case 'other_income':
      return '/app/other-income'
    case 'transfer':
    case 'adjustment':
      return '/app/bank-accounts'
    case 'loan':
      return '/app/loans'
    case 'sales_order':
      return '/app/sales/documents'
    case 'purchase_order':
      return '/app/purchase-orders'
    default:
      return null
  }
}
