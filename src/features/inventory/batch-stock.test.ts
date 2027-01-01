import { describe, expect, test } from 'vitest'

import {
  BatchStockError,
  allocateBatches,
  batchBalances,
  splitAcrossBatches,
  takeFromBatch,
} from '#/features/inventory/batch-stock.ts'

const movement = (
  batchNo: string,
  direction: 'in' | 'out',
  quantity: string,
  expiryDate = '',
  itemId = 'i',
) => ({ itemId, batchNo, direction, quantity, expiryDate })

const stock = () =>
  batchBalances([
    movement('LATE', 'in', '10', '2027-12-31'),
    movement('SOON', 'in', '5', '2027-03-31'),
    movement('SOON', 'out', '2'),
    movement('OLD', 'in', '4', '2026-12-31'),
    movement('', 'in', '7'),
    movement('X', 'in', '1', '', 'other'),
  ])

const take = (quantity: string, batchNo: string, balances = stock()) =>
  takeFromBatch(balances, {
    itemId: 'i',
    itemName: 'Syrup',
    quantity,
    batchNo,
    onDate: '2027-01-15',
  })

describe('batch stock', () => {
  test('adds up each batch and keeps its expiry', () => {
    expect(stock().filter((b) => b.itemId === 'i')).toContainEqual({
      itemId: 'i',
      batchNo: 'SOON',
      expiryDate: '2027-03-31',
      quantity: '3',
    })
  })

  const auto = (quantity: string, unitFactor?: string) =>
    allocateBatches(stock(), {
      itemId: 'i',
      itemName: 'Syrup',
      quantity,
      unitFactor,
      onDate: '2027-01-15',
    }).map((part) => [part.batchNo, part.quantity])

  test('without a choice, the soonest expiry goes first, split if needed', () => {
    expect(auto('2')).toEqual([['SOON', '2']])
    expect(auto('5')).toEqual([
      ['SOON', '3'],
      ['LATE', '2'],
    ])
    // Expired stock is passed over, and undated stock goes last.
    expect(auto('20')).toEqual([
      ['SOON', '3'],
      ['LATE', '10'],
      ['', '7'],
    ])
    expect(() => auto('21')).toThrow(BatchStockError)
  })

  test('a batch gives whole units of the line only', () => {
    // 2 strips of 2: SOON holds 3 pieces, so only one strip comes from it.
    expect(auto('2', '2')).toEqual([
      ['SOON', '1'],
      ['LATE', '1'],
    ])
  })

  test('each take lowers what is left for the next line', () => {
    const balances = stock()
    take('3', 'SOON', balances)
    expect(() => take('1', 'SOON', balances)).toThrow('0 left')
  })

  test('a chosen batch must be in date and have enough', () => {
    expect(() => take('1', 'OLD')).toThrow('expired')
    expect(() => take('6', 'SOON')).toThrow('3 left')
    expect(() => take('1', 'NOPE')).toThrow(BatchStockError)
  })
})

const row = (
  movementType: string,
  referenceId: string,
  expiryDate: string,
  minute: number,
  referenceType = 'purchase_bill',
) => ({
  itemId: 'i',
  batchNo: 'A',
  direction:
    movementType === 'purchase_in' ? ('in' as const) : ('out' as const),
  quantity: '1',
  expiryDate,
  movementType,
  referenceType,
  referenceId,
  createdAt: new Date(2027, 0, 1, 0, minute),
})

describe('a batch expiry date', () => {
  test('comes from the latest purchase still standing, in any order', () => {
    const [batch] = batchBalances([
      row('purchase_in', 'b2', '2028-05-01', 2),
      row('purchase_in', 'b1', '2027-05-01', 1),
      row('purchase_in', 'bad', '2020-01-01', 3),
      row('purchase_return_out', 'bad', '', 4, 'purchase_bill_cancel'),
    ])
    expect(batch.expiryDate).toBe('2028-05-01')
  })
})

describe('stock leaving without a chosen batch', () => {
  const reader = {
    listByItemIds: async () =>
      (
        [
          ['', '2', ''],
          ['LATE', '5', '2028-01-01'],
          ['OLD', '3', '2020-01-01'],
        ] as const
      ).map(([batchNo, quantity, expiryDate]) => ({
        ...row('purchase_in', batchNo, expiryDate, 1),
        batchNo,
        quantity,
      })) as never,
  }
  const out = (quantity: string) => {
    const line: {
      itemId: string
      quantity: string
      movementType: string
      batchNo?: string
    } = { itemId: 'i', quantity, movementType: 'adjustment_out' }
    return splitAcrossBatches(reader, 'c', [line])
  }

  test('comes out of the oldest batches first, blank last', async () => {
    expect(
      (await out('9')).map((line) => [line.batchNo, line.quantity]),
    ).toEqual([
      ['OLD', '3'],
      ['LATE', '5'],
      [undefined, '1'],
    ])
  })
})

describe('undoing a purchase made before batch numbers', () => {
  test('takes the never-numbered stock, not a batch entered since', async () => {
    const reader = {
      listByItemIds: async () =>
        ['', 'A'].map((batchNo) => ({
          ...row('purchase_in', batchNo, '', 1),
          batchNo,
          quantity: '10',
        })) as never,
    }
    const line: {
      itemId: string
      quantity: string
      movementType: string
      batchNo?: string
    } = { itemId: 'i', quantity: '12', movementType: 'purchase_return_out' }
    const parts = await splitAcrossBatches(reader, 'c', [line], {
      blankFirst: true,
    })
    expect(parts.map((part) => [part.batchNo, part.quantity])).toEqual([
      [undefined, '10'],
      ['A', '2'],
    ])
  })
})
