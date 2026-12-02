import { describe, expect, test } from 'vitest'

import { resolveBillDiscount } from '#/features/accounting/voucher-math.ts'
import { isAmountTyping, isValidAmount } from '#/lib/amount-schema.ts'

describe('resolveBillDiscount', () => {
  test('uses the typed rupees as they are', () => {
    expect(resolveBillDiscount('amount', '250', '10000.00')).toBe('250')
  })

  test('works out a percentage of the bill before extra charges', () => {
    expect(resolveBillDiscount('percent', '2', '10000.00')).toBe('200.00')
    expect(resolveBillDiscount('percent', '2.5', '1180.00')).toBe('29.50')
  })

  test('a blank or unfinished percentage is no discount', () => {
    expect(resolveBillDiscount('percent', '', '10000.00')).toBe('0.00')
    expect(resolveBillDiscount('percent', '.', '10000.00')).toBe('0.00')
  })

  test('never discounts more than the whole bill or below nothing', () => {
    expect(resolveBillDiscount('percent', '150', '1000.00')).toBe('1000.00')
    expect(resolveBillDiscount('percent', '-5', '1000.00')).toBe('0.00')
  })
})

describe('amount typing', () => {
  test.each(['', '-', '12.', '.5', '+3', '250.50'])('keeps %j', (value) => {
    expect(isAmountTyping(value)).toBe(true)
  })

  test.each(['2%', 'abc', '1,000', '1e3', '1.2.3'])('rejects %j', (value) => {
    expect(isAmountTyping(value)).toBe(false)
  })

  test('an unfinished entry is not yet a valid amount', () => {
    expect(isValidAmount('-')).toBe(false)
    expect(isValidAmount('.')).toBe(false)
    expect(isValidAmount('12.')).toBe(true)
  })
})
