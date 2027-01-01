import { expect, test } from 'vitest'

import {
  bulkChanges,
  cellProblem,
  cellValue,
  editCell,
} from '#/features/inventory/bulk-items-edit.ts'

import type { ItemRecord } from '#/features/inventory/item-service.ts'

const item = {
  id: 'item-1',
  name: 'Yarn',
  saleRate: '100.00',
  purchaseRate: '80.00',
  mrp: '0.00',
  gstRate: '5.00',
  hsnCode: '5205',
  itemGroup: 'Yarn',
  reorderLevel: '0',
} as ItemRecord

test('keeps typed cells and forgets one that is back to its saved value', () => {
  const edits = editCell({}, item, 'saleRate', '120')
  expect(cellValue(item, 'saleRate', edits)).toBe('120')
  expect(cellValue(item, 'mrp', edits)).toBe('')
  expect(editCell(edits, item, 'saleRate', '100.00')).toEqual({})
})

test('sends only real changes', () => {
  let edits = editCell({}, item, 'saleRate', '100')
  edits = editCell(edits, item, 'gstRate', '5.0')
  expect(bulkChanges([item], edits)).toEqual([])
  edits = editCell(edits, item, 'mrp', '150')
  expect(bulkChanges([item], edits)).toEqual([
    { itemId: 'item-1', patch: { mrp: '150' } },
  ])
})

test('points at the wrong cell', () => {
  let edits = editCell({}, item, 'saleRate', 'abc')
  expect(cellProblem(item, 'saleRate', edits)).toBeTruthy()
  expect(cellProblem(item, 'purchaseRate', edits)).toBeNull()
  // Without a minimum, only wholesale customers get the wholesale rate.
  edits = editCell({}, item, 'wholesaleRate', '90')
  expect(cellProblem(item, 'wholesaleMinQuantity', edits)).toBeNull()
})
