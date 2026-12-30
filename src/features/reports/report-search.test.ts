import { describe, expect, test } from 'vitest'

import {
  periodRange,
  periodSearch,
  reportSearchSchema,
  rowHref,
  searchPeriod,
} from '#/features/reports/report-search.ts'

const ID = '0a8f1f0e-1f0b-4a53-9d0e-0d6a5a3b1c11'

describe('report address', () => {
  test('drops values it does not understand instead of failing', () => {
    expect(
      reportSearchSchema.parse({ period: 'soon', party: 'x', from: '1/2/26' }),
    ).toEqual({})
  })

  test('a shared custom period opens as the same dates', () => {
    const period = {
      preset: 'custom',
      startDate: '2026-05-01',
      endDate: '2026-05-09',
    } as const
    const search = reportSearchSchema.parse(periodSearch(period))
    expect(searchPeriod(search, 'this_month')).toEqual(period)
    expect(periodRange(period, '2026-06-01')).toEqual({
      from: '2026-05-01',
      to: '2026-05-09',
    })
    expect(searchPeriod({}, 'today')).toEqual({ preset: 'today' })
  })
})

describe('rowHref', () => {
  test('opens the bill, and the original bill for a return', () => {
    expect(
      rowHref('sale-register', { id: 'n', docId: ID, kind: 'sale_return' }),
    ).toBe(`/app/sales?view=${ID}`)
    expect(rowHref('day-book', { docId: ID, kind: 'receipt' })).toBe(
      `/app/payments/${ID}/print`,
    )
    expect(rowHref('cash-flow', { docId: null, kind: 'journal' })).toBeNull()
  })

  test('explains a total with the report behind it, for the same period', () => {
    expect(rowHref('party-profit', { id: ID }, { period: 'last_month' })).toBe(
      `/app/reports/bill-profit?period=last_month&party=${ID}`,
    )
    expect(rowHref('party-profit', { id: ID })).toBe(
      `/app/reports/bill-profit?period=this_month&party=${ID}`,
    )
    expect(rowHref('stock-by-category', { id: 'A & B' })).toBe(
      '/app/reports/stock-summary?category=A+%26+B',
    )
    expect(rowHref('item-profit', { id: 'charges' })).toBeNull()
  })
})
