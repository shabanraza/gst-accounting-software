import Decimal from 'decimal.js'

import type { PeriodRange } from '#/lib/list-period.ts'

/** Search, period and order for lists that load whole, newest first. */
export function filterOrders<T extends { createdAt: Date }>(
  rows: Array<T>,
  filter: { search: string; range: PeriodRange },
  describe: (row: T) => { number: string; party: string; date: string },
): Array<T> {
  const term = filter.search.trim().toLowerCase()
  const { startDate, endDate } = filter.range
  return rows
    .map((row) => ({ row, ...describe(row) }))
    .filter(
      ({ number, party, date }) =>
        (!term || `${number} ${party}`.toLowerCase().includes(term)) &&
        (!startDate || date >= startDate) &&
        (!endDate || date <= endDate),
    )
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        right.row.createdAt.getTime() - left.row.createdAt.getTime(),
    )
    .map(({ row }) => row)
}

export function sumAmounts(rows: Array<{ totalAmount: string }>): string {
  return rows
    .reduce((sum, row) => sum.plus(row.totalAmount), new Decimal(0))
    .toFixed(2)
}
