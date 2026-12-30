import { describe, expect, it } from 'vitest'

import {
  financialYearLabel,
  periodLabel,
  resolvePeriod,
} from '#/lib/list-period.ts'

describe('resolvePeriod', () => {
  it('has no bounds for all time', () => {
    expect(resolvePeriod({ preset: 'all' }, '2026-12-30')).toEqual({})
  })

  it('runs a week from Monday to Sunday, across a month end', () => {
    const week = { startDate: '2026-11-30', endDate: '2026-12-06' }
    for (const today of ['2026-11-30', '2026-12-02', '2026-12-06']) {
      expect(resolvePeriod({ preset: 'this_week' }, today)).toEqual(week)
    }
  })

  it('covers whole calendar months, across a year end and in a leap year', () => {
    expect(resolvePeriod({ preset: 'this_month' }, '2028-02-10')).toEqual({
      startDate: '2028-02-01',
      endDate: '2028-02-29',
    })
    expect(resolvePeriod({ preset: 'last_month' }, '2027-01-05')).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    })
  })

  it('uses quarters of the April to March year', () => {
    expect(resolvePeriod({ preset: 'this_quarter' }, '2027-02-15')).toEqual({
      startDate: '2027-01-01',
      endDate: '2027-03-31',
    })
    expect(resolvePeriod({ preset: 'this_quarter' }, '2026-04-01')).toEqual({
      startDate: '2026-04-01',
      endDate: '2026-06-30',
    })
  })

  it('turns the financial year over on 1 April', () => {
    expect(resolvePeriod({ preset: 'this_fy' }, '2027-03-31')).toEqual({
      startDate: '2026-04-01',
      endDate: '2027-03-31',
    })
    expect(resolvePeriod({ preset: 'this_fy' }, '2027-04-01')).toEqual({
      startDate: '2027-04-01',
      endDate: '2028-03-31',
    })
    expect(resolvePeriod({ preset: 'last_fy' }, '2027-03-31')).toEqual({
      startDate: '2025-04-01',
      endDate: '2026-03-31',
    })
  })

  it('takes custom dates in either order', () => {
    expect(
      resolvePeriod(
        { preset: 'custom', startDate: '2026-05-10', endDate: '2026-05-01' },
        '2026-12-30',
      ),
    ).toEqual({ startDate: '2026-05-01', endDate: '2026-05-10' })
  })
})

describe('periodLabel', () => {
  it('names the financial year it covers', () => {
    expect(periodLabel({ preset: 'this_fy' }, '2026-12-30')).toBe(
      'This year (2026-27)',
    )
    expect(periodLabel({ preset: 'last_fy' }, '2026-12-30')).toBe(
      'Last year (2025-26)',
    )
  })
})

describe('financialYearLabel', () => {
  it('names both years, across a century too', () => {
    expect(financialYearLabel('2026-04-01')).toBe('FY 2026-27')
    expect(financialYearLabel('2099-04-01')).toBe('FY 2099-00')
  })
})
