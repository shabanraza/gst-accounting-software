import { describe, expect, it } from 'vitest'

import { orderAmounts } from '#/features/documents/order-amounts.ts'

const line = { quantity: '3', rate: '100', gstRate: '18.00' }

describe('orderAmounts', () => {
  it('adds GST after the discount, as the bill made from it will', () => {
    const { lines, ...totals } = orderAmounts([
      { ...line, discountPercent: '10' },
      { quantity: '1', rate: '50', gstRate: '0' },
    ])
    expect(lines[0]).toEqual({
      discountAmount: '30.00',
      taxableAmount: '270.00',
      gstAmount: '48.60',
      lineTotal: '318.60',
    })
    expect(totals).toEqual({
      taxableAmount: '320.00',
      gstAmount: '48.60',
      totalAmount: '368.60',
    })
  })

  it('charges no GST on a line saved without a rate of it', () => {
    expect(orderAmounts([{ quantity: '2', rate: '10.50' }]).totalAmount).toBe(
      '21.00',
    )
  })

  it('counts a half-typed line as nothing', () => {
    expect(
      orderAmounts([{ quantity: 'x', rate: '', gstRate: '18' }]).totalAmount,
    ).toBe('0.00')
  })
})
