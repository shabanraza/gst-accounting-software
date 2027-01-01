import { describe, expect, test } from 'vitest'

import {
  computeWithholding,
  withholdingRateProblem,
} from '#/features/tax-withholding/withholding.ts'

describe('computeWithholding', () => {
  test('takes the typed percent of the base, rounded half up to paise', () => {
    expect(computeWithholding('1180.00', '1')).toEqual({
      rate: '1',
      amount: '11.80',
    })
    expect(computeWithholding('1005.00', '0.1').amount).toBe('1.01')
    expect(computeWithholding('1000000.00', '0.075').amount).toBe('750.00')
  })

  test('a blank or zero rate takes nothing', () => {
    expect(computeWithholding('1000.00', '')).toEqual({
      rate: '0',
      amount: '0.00',
    })
    expect(computeWithholding('1000.00', undefined).amount).toBe('0.00')
    expect(computeWithholding('1000.00', '0.00').rate).toBe('0')
  })

  test('refuses a rate that is not a percent below 100', () => {
    for (const rate of ['-1', 'abc', '100', '1.23456']) {
      expect(withholdingRateProblem(rate)).not.toBeNull()
      expect(() => computeWithholding('100', rate)).toThrow()
    }
    expect(withholdingRateProblem('2.5')).toBeNull()
  })
})
