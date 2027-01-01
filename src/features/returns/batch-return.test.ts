import { describe, expect, test } from 'vitest'

import {
  assertBatchReturnable,
  priceReturnLine,
} from '#/features/returns/credit-debit-note-service.ts'

const line = (batchNo: string, quantity: string, value: string) => ({
  itemId: 'i',
  batchNo,
  quantity,
  gstRate: '0',
  taxableAmount: value,
  lineTotal: value,
})
const document = {
  id: 'd',
  lines: [line('A', '1', '10.00'), line('B', '5', '500.00')],
}
const back = (batchNo: string, quantity: string) => ({
  itemId: 'i',
  batchNo,
  quantity,
  rate: '0',
  gstRate: '0',
})

describe('returning a batch', () => {
  const deps = {
    notes: { listByReference: async () => [{ id: 'n' }] as never },
    stock: {
      listByReference: async (_company: string, type: string) =>
        type === 'sales_return'
          ? [{ itemId: 'i', batchNo: 'B', quantity: '4' }]
          : [],
    },
  }
  const returning = (batchNo: string, quantity: string) =>
    assertBatchReturnable(deps, 'c', 'sales_return', document, [
      back(batchNo, quantity),
    ])

  test('is limited to what was billed of it, less earlier returns', async () => {
    await expect(returning('A', '2')).rejects.toThrow('Only 1 of batch A')
    await expect(returning('B', '2')).rejects.toThrow('Only 5 of batch B')
    await expect(returning('B', '1')).resolves.toBeUndefined()
  })

  test('is priced at what that batch was sold for', () => {
    const supply = { companyStateCode: '27', partyStateCode: '27' }
    expect(
      priceReturnLine(document, back('B', '1'), supply).taxableAmount,
    ).toBe('100.00')
  })
})
