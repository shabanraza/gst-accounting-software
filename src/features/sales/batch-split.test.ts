import { describe, expect, test } from 'vitest'

import { splitBatchLine } from '#/features/sales/sales-invoice-service.ts'

describe('a line shared across batches', () => {
  test('keeps its totals, with no amount on a free-only part', () => {
    const parts = splitBatchLine(
      {
        id: 'l',
        itemId: 'i',
        quantity: '3',
        freeQuantity: '2',
        discountAmount: '0.00',
        taxableAmount: '10.00',
        gstAmount: '1.80',
        lineTotal: '11.80',
      } as never,
      [
        { batchNo: 'A', expiryDate: '', quantity: '1' },
        { batchNo: 'B', expiryDate: '', quantity: '2' },
        { batchNo: 'C', expiryDate: '', quantity: '2' },
      ],
    )
    expect(
      parts.map((part) => [
        part.quantity,
        part.freeQuantity,
        part.taxableAmount,
        part.gstAmount,
      ]),
    ).toEqual([
      ['1', '', '3.33', '0.60'],
      ['2', '', '6.67', '1.20'],
      ['0', '2', '0.00', '0.00'],
    ])
  })
})
