import { describe, expect, it } from 'vitest'

import {
  creditDayChoices,
  creditDaysBetween,
  lineDiscountPercent,
  savedLineDiscount,
} from '#/features/accounting/voucher-math.ts'

describe('a rupee discount on a line', () => {
  it('is stored as a percent that gives the same rupees back', () => {
    const line = { quantity: '3', rate: '33.33', discountPercent: '10' }
    const percent = lineDiscountPercent({ ...line, discountMode: 'amount' })
    expect(((99.99 * Number(percent)) / 100).toFixed(2)).toBe('10.00')
    expect(lineDiscountPercent({ ...line, discountMode: 'percent' })).toBe('10')
  })

  it('is no discount on a line worth nothing', () => {
    expect(
      lineDiscountPercent({
        quantity: '0',
        rate: '10',
        discountPercent: '5',
        discountMode: 'amount',
      }),
    ).toBe('0')
  })

  it('opens for editing in rupees when the percent is not exact', () => {
    const saved = { quantity: '3', rate: '33.33' }
    expect(
      savedLineDiscount({
        ...saved,
        discountPercent: '10.00',
        discountAmount: '10.00',
      }),
    ).toEqual({ discountPercent: '10', discountMode: 'percent' })
    expect(
      savedLineDiscount({
        quantity: '1',
        rate: '999.00',
        discountPercent: '5.01',
        discountAmount: '50.00',
      }),
    ).toEqual({ discountPercent: '50.00', discountMode: 'amount' })
  })
})

describe('credit days', () => {
  it('offers the usual terms and the one agreed with the party', () => {
    expect(creditDayChoices(21)).toContain(21)
    expect(creditDayChoices(30)).toEqual([0, 7, 15, 30, 45, 60, 90])
  })

  it('counts the days to the due date', () => {
    expect(creditDaysBetween('2026-12-20', '2027-01-04')).toBe(15)
    expect(creditDaysBetween('2026-12-20', '2026-12-19')).toBeNull()
  })
})
