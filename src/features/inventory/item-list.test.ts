import { expect, test } from 'vitest'

import { selectItems, stockLabel } from '#/features/inventory/item-list.ts'

import type { ItemRecord } from '#/features/inventory/item-service.ts'

const item = (name: string, day: number, values: Partial<ItemRecord> = {}) =>
  ({
    id: name,
    name,
    alias: '',
    hsnCode: '3926',
    itemGroup: 'General',
    baseUnit: 'Meter',
    alternateUnit: '',
    conversionFactor: '1',
    tracksInventory: true,
    createdAt: new Date(2026, 0, day),
    ...values,
  }) as ItemRecord

const items = [
  item('Cloth', 1),
  item('Buttons', 2, { itemGroup: 'Trims', barcode: '8901234567890' }),
  item('Stitching', 3, { tracksInventory: false }),
  item('Old lace', 4, { isActive: false }),
]
const stock = new Map([
  ['Cloth', { quantity: '5', value: '900.00', isLow: true }],
  ['Buttons', { quantity: '100', value: '50.00', isLow: false }],
])
const names = (view: Partial<Parameters<typeof selectItems>[2]>) =>
  selectItems(items, stock, {
    search: '',
    filter: 'all',
    group: '',
    sort: 'name',
    ...view,
  }).map((entry) => entry.name)

test('filters and hides inactive items unless asked for', () => {
  expect(names({})).toEqual(['Buttons', 'Cloth', 'Stitching'])
  expect(names({ filter: 'inactive' })).toEqual(['Old lace'])
  expect(names({ search: 'lace' })).toEqual(['Old lace'])
  expect(names({ filter: 'service' })).toEqual(['Stitching'])
  expect(names({ filter: 'low' })).toEqual(['Cloth'])
  expect(names({ group: 'Trims' })).toEqual(['Buttons'])
  expect(names({ search: '89012' })).toEqual(['Buttons'])
})

test('sorts by stock, value and date added', () => {
  expect(names({ sort: 'stock' })).toEqual(['Buttons', 'Cloth', 'Stitching'])
  expect(names({ sort: 'value' })).toEqual(['Cloth', 'Buttons', 'Stitching'])
  expect(names({ sort: 'newest' })).toEqual(['Stitching', 'Buttons', 'Cloth'])
})

test('shows stock in the second unit too', () => {
  expect(stockLabel(items[0], '120.000')).toBe('120 Meter')
  expect(
    stockLabel(
      item('Bale', 1, { alternateUnit: 'Thaan', conversionFactor: '50' }),
      '120',
    ),
  ).toBe('120 Meter (2.4 Thaan)')
})
