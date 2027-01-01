import { describe, expect, test } from 'vitest'

import {
  isWholesaleQuantity,
  repriceForBuyer,
  repriceLines,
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

  const line = {
    key: 'a',
    itemId: 'soap',
    quantity: '1',
    rate: '100.00',
    discountPercent: '5',
  }
  const itemOf = (id: string) => (id === 'soap' ? item : undefined)
  const reprice = (before: typeof line, after: typeof line) =>
    repriceLines([before], [after], itemOf, () => exclusive)[0]

  test('the rate follows the quantity both ways', () => {
    const many = reprice(line, { ...line, quantity: '12' })
    expect(many).toMatchObject({ rate: '80.00', discountPercent: '0' })
    expect(reprice(many, { ...many, quantity: '2' })).toMatchObject({
      rate: '100.00',
      discountPercent: '5',
    })
  })

  test('a rate typed by hand is never replaced', () => {
    const typed = { ...line, rate: '95' }
    expect(reprice(line, typed)).toEqual(typed)
    expect(reprice(typed, { ...typed, quantity: '12' }).rate).toBe('95')
  })

  test('a discount typed in rupees is never replaced', () => {
    const rupees = { ...line, discountMode: 'amount' as const }
    expect(
      repriceLines(
        [rupees],
        [{ ...rupees, quantity: '12' }],
        itemOf,
        () => exclusive,
      )[0],
    ).toMatchObject({ rate: '100.00', discountPercent: '5' })
  })

  test('an item just picked or unknown keeps the rate it came with', () => {
    const picked = { ...line, quantity: '12' }
    expect(reprice({ ...line, itemId: '' }, picked)).toEqual(picked)
    const gone = { ...line, itemId: 'gone', quantity: '12' }
    expect(reprice({ ...gone, quantity: '1' }, gone)).toEqual(gone)
  })

  test('a price that includes GST follows how rates are typed', () => {
    const inclusive = { ...item, saleRate: '118.00', saleRateInclusive: true }
    expect(
      repriceLines(
        [line],
        [line],
        () => inclusive,
        () => exclusive,
        () => ({ taxMode: 'inclusive' }),
      )[0].rate,
    ).toBe('118.00')
  })
})

describe('wholesale customers and second units', () => {
  test('a wholesale customer gets the wholesale rate at any quantity', () => {
    expect(
      resolveSalePrice(
        { ...item, wholesaleMinQuantity: '0' },
        '1',
        { ...exclusive, wholesale: true },
      ),
    ).toEqual({ rate: '80.00', discountPercent: '0' })
    expect(
      resolveSalePrice({ ...item, wholesaleRate: '0.00' }, '1', {
        ...exclusive,
        wholesale: true,
      }),
    ).toEqual({ rate: '100.00', discountPercent: '5' })
  })

  test('a second unit is priced and counted in base units', () => {
    expect(resolveSalePrice(item, '1', exclusive, '12').rate).toBe('960.00')
    expect(resolveSalePrice(item, '1', exclusive, '6').rate).toBe('600.00')
    expect(
      resolveSalePrice(item, '2', { ...exclusive, listRate: '90.00' }, '12')
        .rate,
    ).toBe('1080.00')
  })

  const line = {
    key: 'a',
    itemId: 'i',
    quantity: '1',
    rate: '100.00',
    discountPercent: '5',
    unitFactor: '1',
  }

  test('changing the unit reprices a line at its own price', () => {
    const [next] = repriceLines(
      [line],
      [{ ...line, unitFactor: '6' }],
      () => item,
      () => exclusive,
    )
    expect(next).toMatchObject({ rate: '600.00', discountPercent: '5' })
  })

  test('changing the unit converts a typed rate', () => {
    const typed = { ...line, rate: '90.00' }
    const [next] = repriceLines(
      [typed],
      [{ ...typed, unitFactor: '12' }],
      () => item,
      () => exclusive,
    )
    expect(next.rate).toBe('1080.00')
  })
})

describe('choosing the customer', () => {
  const line = {
    key: 'a',
    itemId: 'i',
    quantity: '1',
    rate: '100.00',
    discountPercent: '5',
  }

  test('lines at their own price follow a wholesale customer', () => {
    const [next] = repriceForBuyer(
      [line],
      () => item,
      () => exclusive,
      { wholesale: true, keepsPriceList: true },
    )
    expect(next).toMatchObject({ rate: '80.00', discountPercent: '0' })
  })

  test('a typed rate stays', () => {
    const typed = { ...line, rate: '95.00' }
    expect(
      repriceForBuyer(
        [typed],
        () => item,
        () => exclusive,
        { wholesale: true, keepsPriceList: true },
      ),
    ).toEqual([typed])
  })

  test('the price list rate of the previous customer is dropped', () => {
    const listed = { ...line, rate: '90.00', discountPercent: '0' }
    const [next] = repriceForBuyer(
      [listed],
      () => item,
      () => ({ ...exclusive, listRate: '90.00' }),
      { wholesale: false, keepsPriceList: false },
    )
    expect(next).toMatchObject({ rate: '100.00', discountPercent: '5' })
  })
})
