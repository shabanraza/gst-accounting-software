import Decimal from 'decimal.js'

import { NUMBER_KINDS, reportSpec } from '#/features/reports/report-specs.ts'
import type {
  CellKind,
  ReportCondition,
  ReportId,
  ReportMeasure,
  ReportSource,
  ReportSpec,
} from '#/features/reports/report-specs.ts'

/** Amounts and quantities are decimal strings; blank text is ''. */
export type ReportRow = Record<string, string | null>

export type ReportQuery = {
  companyId: string
  report: ReportId
  /** Inclusive dates; left out for all time. */
  from?: string
  to?: string
  partyId?: string
  itemId?: string
  category?: string
  kind?: string
  accountId?: string
  search?: string
  sort?: string
  dir?: 'asc' | 'desc'
  /** Rows to skip and rows to return. */
  offset?: number
  limit?: number
}

export type ReportResult = {
  rows: Array<ReportRow>
  /** Over every matching row, not only the ones returned. */
  totals: ReportRow
  rowCount: number
  /** Balance brought forward, for reports that have one. */
  opening: string | null
}

export interface ReportRepository {
  run: (query: ReportQuery) => Promise<ReportResult>
}

export const DEFAULT_REPORT_LIMIT = 100
/** Safety stop for a single request; exports ask page by page. */
export const MAX_REPORT_LIMIT = 1000

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

const ZERO = new Decimal(0)

/** Numeric fields of the source rows; every other field is text. */
export const QUANTITY_FIELDS = new Set([
  'quantity',
  'returned',
  'quantityIn',
  'quantityOut',
  'closing',
  'reorderLevel',
  'shortBy',
])

/** Reads one source for a company, before any filter except its own scope. */
export type SourceReader = (
  source: ReportSource,
  query: ReportQuery,
) => Promise<Array<ReportRow>>

export function resolveSort(spec: ReportSpec, query: ReportQuery) {
  const asked = spec.columns.find((column) => column.id === query.sort)
  const column =
    asked ??
    spec.columns.find((candidate) => candidate.id === spec.sort.by) ??
    spec.columns[0]
  return { column, dir: asked && query.dir ? query.dir : spec.sort.dir }
}

/** The source fields a query narrows by; the period is handled apart. */
export function queryConditions(
  spec: ReportSpec,
  query: ReportQuery,
): Array<ReportCondition> {
  const conditions = [...(spec.where ?? [])]
  const add = (field: string, value: string | undefined) => {
    if (value) conditions.push({ field, in: [value] })
  }
  if (spec.source !== 'stock' && spec.source !== 'cash') {
    add('partyId', query.partyId)
  }
  if (spec.source === 'lines') add('itemId', query.itemId)
  if (spec.filters?.includes('category')) add('category', query.category)
  if (spec.filters?.includes('kind')) add('kind', query.kind)
  return conditions
}

export function measureColumns(spec: ReportSpec) {
  return spec.columns
    .filter((column) => column.total)
    .map((column) => column.id)
}

export function isNumberKind(kind: CellKind) {
  return NUMBER_KINDS.includes(kind)
}

export function percentOf(part: Decimal.Value, whole: Decimal.Value) {
  const base = new Decimal(whole)
  return base.isZero() ? null : new Decimal(part).div(base).mul(100).toFixed(2)
}

/** Writes numbers the same way whichever store they came from. */
export function cleanValue(kind: CellKind, value: unknown): string | null {
  if (value === null || value === undefined) return null
  if (kind === 'money' || kind === 'percent') {
    return value === '' ? null : new Decimal(String(value)).toFixed(2)
  }
  if (kind === 'quantity') {
    return value === ''
      ? null
      : new Decimal(String(value)).toDecimalPlaces(3).toFixed()
  }
  return String(value)
}

export function cleanTotals(spec: ReportSpec, sums: ReportRow): ReportRow {
  const totals: ReportRow = {}
  for (const column of spec.columns) {
    if (column.total) {
      totals[column.id] = cleanValue(column.kind, sums[column.id] ?? '0')
    }
  }
  for (const [id, [part, whole]] of Object.entries(spec.percent ?? {})) {
    totals[id] = percentOf(totals[part] ?? 0, totals[whole] ?? 0)
  }
  return totals
}

function matches(row: ReportRow, condition: ReportCondition) {
  const value = row[condition.field]
  return value !== null && condition.in.includes(value)
}

function measure(rows: Array<ReportRow>, spec: ReportMeasure): string | null {
  if ('pick' in spec) return rows[0]?.[spec.pick] ?? null
  const used = spec.when
    ? rows.filter((row) => matches(row, spec.when as ReportCondition))
    : rows
  if ('count' in spec) return String(used.length)
  return used.reduce((sum, row) => sum.plus(row[spec.sum] || 0), ZERO).toFixed()
}

function groupRows(rows: Array<ReportRow>, spec: ReportSpec) {
  if (!spec.group) return rows
  const { by, measures } = spec.group
  const groups = new Map<string, Array<ReportRow>>()
  for (const row of rows) {
    const key = row[by] ?? ''
    const group = groups.get(key)
    if (group) group.push(row)
    else groups.set(key, [row])
  }
  return [...groups].map(([key, members]) => {
    const result: ReportRow = { id: key }
    for (const [id, entry] of Object.entries(measures)) {
      result[id] = measure(members, entry)
    }
    return result
  })
}

function finishRow(spec: ReportSpec, row: ReportRow): ReportRow {
  const result = { ...row }
  for (const [id, [part, whole]] of Object.entries(spec.percent ?? {})) {
    result[id] = percentOf(row[part] || 0, row[whole] || 0)
  }
  for (const column of spec.columns) {
    result[column.id] = cleanValue(column.kind, result[column.id])
  }
  return result
}

function textOrder(left: string, right: string) {
  return left < right ? -1 : left > right ? 1 : 0
}

function byColumn(
  spec: ReportSpec,
  query: ReportQuery,
): (left: ReportRow, right: ReportRow) => number {
  const { column, dir } = resolveSort(spec, query)
  const sign = dir === 'asc' ? 1 : -1
  return (left, right) => {
    const a = left[column.id]
    const b = right[column.id]
    const noA = a === null || a === undefined || a === ''
    const noB = b === null || b === undefined || b === ''
    if (noA || noB) {
      if (noA !== noB) return noA ? 1 : -1
    } else {
      const order = isNumberKind(column.kind)
        ? new Decimal(a).comparedTo(b)
        : (column.natural ? a.length - b.length : 0) ||
          textOrder(a.toLowerCase(), b.toLowerCase())
      if (order !== 0) return order * sign
    }
    // Same value: the order things were entered, then a fixed order.
    const entered = Number(left.createdAt ?? 0) - Number(right.createdAt ?? 0)
    return entered * sign || textOrder(left.id ?? '', right.id ?? '') * sign
  }
}

/** The reference engine: tests and no-DB dev. The SQL one must match it. */
export async function runReportInMemory(
  read: SourceReader,
  query: ReportQuery,
): Promise<ReportResult> {
  const spec = reportSpec(query.report)
  const conditions = queryConditions(spec, query)
  const scoped = (await read(spec.source, query)).filter((row) =>
    conditions.every((condition) => matches(row, condition)),
  )
  const dated = (row: ReportRow) => row.date !== undefined && row.date !== null
  const inPeriod = scoped.filter(
    (row) =>
      !dated(row) ||
      ((!query.from || (row.date ?? '') >= query.from) &&
        (!query.to || (row.date ?? '') <= query.to)),
  )
  const term = query.search?.trim().toLowerCase()
  const rows = groupRows(inPeriod, spec)
    .map((row) => finishRow(spec, row))
    .filter(
      (row) =>
        !spec.nonZero ||
        spec.nonZero.some((id) => !new Decimal(row[id] || 0).isZero()),
    )
    .filter(
      (row) =>
        !term ||
        spec.search.some((id) => row[id]?.toLowerCase().includes(term)),
    )
    .sort(byColumn(spec, query))

  const sums: ReportRow = {}
  for (const id of measureColumns(spec)) {
    sums[id] = measure(rows, { sum: id })
  }
  const offset = query.offset ?? 0
  const { opening } = spec
  return {
    rows: rows.slice(offset, offset + (query.limit ?? DEFAULT_REPORT_LIMIT)),
    totals: cleanTotals(spec, sums),
    rowCount: rows.length,
    opening: opening
      ? new Decimal(
          measure(
            query.from
              ? scoped.filter((row) => (row.date ?? '') < (query.from ?? ''))
              : [],
            { sum: opening },
          ) ?? 0,
        ).toFixed(2)
      : null,
  }
}
