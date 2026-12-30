import { describe, expect, test } from 'vitest'

import {
  isWholesaleQuantity,
  repriceForQuantity,
  resolveSalePrice,
} from '#/features/inventory/sale-price.ts'

const item = {
  saleRate: '100.00',
  saleRateInclusive: false,
  wholesaleRate: '80.00',
  wholesaleMinQuantity: '10',
  saleDiscountPercent: '5',
  gstRate: '18.00',
}
const exclusive = { taxMode: 'exclusive' as const }

describe('sale price', () => {
  test('the wholesale rate starts at its minimum quantity', () => {
    expect(resolveSalePrice(item, '9.999', exclusive)).toEqual({
      rate: '100.00',
      discountPercent: '5',
    })
    expect(resolveSalePrice(item, '10', exclusive)).toEqual({
      rate: '80.00',
      discountPercent: '0',
    })
  })

  test('without a wholesale rate or minimum the sale rate always applies', () => {
    expect(
      isWholesaleQuantity({ ...item, wholesaleMinQuantity: '0' }, '500'),
    ).toBe(false)
    expect(isWholesaleQuantity({ ...item, wholesaleRate: '0.00' }, '500')).toBe(
      false,
    )
    expect(isWholesaleQuantity(item, 'abc')).toBe(false)
  })

  test('a price list rate wins over both', () => {
    expect(
      resolveSalePrice(item, '50', { ...exclusive, listRate: '90.00' }),
    ).toEqual({ rate: '90.00', discountPercent: '0' })
  })

  test('a price that includes GST is taken apart on a bill that adds it', () => {
    const inclusive = { ...item, saleRate: '118.00', saleRateInclusive: true }
    expect(resolveSalePrice(inclusive, '1', exclusive).rate).toBe('100.00')
    expect(
      resolveSalePrice(inclusive, '1', { taxMode: 'inclusive' }).rate,
    ).toBe('118.00')
  })

  test('the rate follows the quantity both ways', () => {
    const line = { quantity: '1', rate: '100.00', discountPercent: '5' }
    const up = repriceForQuantity(item, line, '12', exclusive)
    expect(up).toEqual({ rate: '80.00', discountPercent: '0' })
    expect(
      repriceForQuantity(
        item,
        { ...line, ...up, quantity: '12' },
        '2',
        exclusive,
      ),
    ).toEqual({ rate: '100.00', discountPercent: '5' })
  })

  test('a rate typed by hand is never replaced', () => {
    const line = { quantity: '1', rate: '95', discountPercent: '5' }
    expect(repriceForQuantity(item, line, '12', exclusive)).toEqual({})
  })
})
