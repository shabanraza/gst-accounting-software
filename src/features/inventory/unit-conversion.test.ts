import { describe, expect, test } from 'vitest'

import {
  baseQuantity,
  convertLineRates,
  convertRate,
  secondUnitFactor,
  trustedUnitFactors,
  unitFactorFor,
} from '#/features/inventory/unit-conversion.ts'

const item = { baseUnit: 'PCS', alternateUnit: 'BOX', conversionFactor: '12' }

describe('second unit', () => {
  test('an item offers its second unit only with a usable conversion', () => {
    expect(secondUnitFactor(item)).toBe('12')
    expect(secondUnitFactor({ ...item, alternateUnit: '' })).toBeNull()
    expect(secondUnitFactor({ ...item, alternateUnit: 'PCS' })).toBeNull()
    expect(secondUnitFactor({ ...item, conversionFactor: '0' })).toBeNull()
    expect(secondUnitFactor({ ...item, conversionFactor: '1' })).toBe('1')
    expect(secondUnitFactor({ ...item, tracksImei: true })).toBeNull()
  })

  test('the factor comes from the unit billed', () => {
    expect(unitFactorFor(item, 'BOX')).toBe('12')
    expect(unitFactorFor(item, 'PCS')).toBe('1')
    expect(unitFactorFor(item, 'KG')).toBe('1')
    expect(unitFactorFor(undefined, 'BOX')).toBe('1')
  })

  test('a saved bill keeps the conversion it was made with', () => {
    expect(
      unitFactorFor({ ...item, conversionFactor: '24' }, 'BOX', '12'),
    ).toBe('12')
    expect(unitFactorFor(item, 'PCS', '12')).toBe('1')
    expect(unitFactorFor(item, 'BOX', 'abc')).toBe('12')
    expect(unitFactorFor(item, 'BOX', '0')).toBe('12')
  })

  test('stock moves the billed and free quantity in the base unit', () => {
    expect(
      baseQuantity({ quantity: '2', freeQuantity: '0.5', unitFactor: '12' }),
    ).toBe('30')
    expect(baseQuantity({ quantity: '0.1', unitFactor: '0.3' })).toBe('0.03')
    expect(baseQuantity({ quantity: '3' })).toBe('3')
  })

  test('a typed rate survives switching units and back', () => {
    expect(convertRate(convertRate('100.00', '12', '1'), '1', '12')).toBe(
      '100.00',
    )
  })

  test('paise survive a change to a much smaller unit', () => {
    expect(convertRate('80.80', '1', '0.001')).toBe('0.0808')
    expect(convertRate('0.50', '1', '0.001')).toBe('0.0005')
    expect(convertRate('0.0808', '0.001', '1')).toBe('80.80')
  })

  test('a rate converts with the unit', () => {
    expect(convertRate('10.00', '1', '12')).toBe('120.00')
    expect(convertRate('120.00', '12', '1')).toBe('10.00')
    expect(convertRate('100.00', '12', '1')).toBe('8.3333')
    expect(convertRate('', '1', '12')).toBe('')
  })

  test('only a line whose unit changed and rate did not is converted', () => {
    const line = { key: 'a', itemId: 'i', rate: '10.00', unitFactor: '1' }
    expect(
      convertLineRates([line], [{ ...line, unitFactor: '12' }])[0].rate,
    ).toBe('120.00')
    expect(
      convertLineRates([line], [{ ...line, unitFactor: '12', rate: '99' }])[0]
        .rate,
    ).toBe('99')
    expect(
      convertLineRates([line], [{ ...line, itemId: 'j', unitFactor: '12' }])[0]
        .rate,
    ).toBe('10.00')
  })
})

describe('unit factors sent with a bill', () => {
  const items = new Map([['i', item]])
  const line = { itemId: 'i', unit: 'BOX', quantity: '1' }

  test('a new bill counts with the item conversion, whatever was sent', () => {
    const sent = [
      { ...line, unitFactor: '5' },
      { ...line, unit: 'CRATE', unitFactor: '5' },
      { ...line, unit: 'PCS', unitFactor: '5' },
    ]
    expect(
      trustedUnitFactors(sent, items, []).map((l) => l.unitFactor),
    ).toEqual(['12', '1', '1'])
  })

  test('an edit keeps the conversion the bill was saved with', () => {
    const saved = [{ ...line, unitFactor: '10' }]
    expect(trustedUnitFactors(saved, items, saved)[0].unitFactor).toBe('10')
  })
})
