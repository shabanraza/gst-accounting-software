import { describe, expect, test } from 'vitest'

import {
  BatchStockError,
  batchBalances,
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

const take = (quantity: string, batchNo?: string, balances = stock()) =>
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

  test('without a choice, the soonest expiry that can cover it goes first', () => {
    expect(take('2')).toEqual({ batchNo: 'SOON', expiryDate: '2027-03-31' })
    expect(take('4')).toEqual({ batchNo: 'LATE', expiryDate: '2027-12-31' })
  })

  test('each take lowers what is left for the next line', () => {
    const balances = stock()
    take('3', undefined, balances)
    expect(take('1', undefined, balances).batchNo).toBe('LATE')
  })

  test('stock without a batch is used after dated batches', () => {
    const balances = stock()
    take('10', 'LATE', balances)
    expect(take('5', undefined, balances)).toEqual({
      batchNo: '',
      expiryDate: '',
    })
  })

  test('a chosen batch must be in date and have enough', () => {
    expect(() => take('1', 'OLD')).toThrow('expired')
    expect(() => take('6', 'SOON')).toThrow('3 left')
    expect(() => take('1', 'NOPE')).toThrow(BatchStockError)
  })

  test('says so when no single batch can cover the line', () => {
    expect(() => take('12')).toThrow('split the line')
  })
})
