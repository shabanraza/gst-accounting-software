import { describe, expect, test } from 'vitest'

import { billProfit } from '#/features/accounting/bill-profit.ts'

const cost = (itemId: string) => (itemId === 'soap' ? '30.00' : undefined)

describe('billProfit', () => {
  test('takes the cost and the discount off the value before GST', () => {
    expect(
      billProfit(
        [
          { itemId: 'soap', quantity: '10', taxableAmount: '500.00' },
          { itemId: 'fitting', quantity: '1', taxableAmount: '100.00' },
        ],
        '100.00',
        cost,
      ),
    ).toEqual({ profit: '200.00', marginPercent: '40' })
  })

  test('shows a loss as a negative amount', () => {
    expect(
      billProfit(
        [{ itemId: 'soap', quantity: '2', taxableAmount: '50.00' }],
        '0',
        cost,
      ),
    ).toEqual({ profit: '-10.00', marginPercent: '-20' })
  })

  test('has no margin when nothing is charged', () => {
    expect(
      billProfit(
        [{ itemId: 'soap', quantity: '', taxableAmount: '0.00' }],
        '',
        cost,
      ),
    ).toEqual({ profit: '0.00', marginPercent: null })
  })
})
