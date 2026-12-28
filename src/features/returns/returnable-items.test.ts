import { describe, expect, test } from 'vitest'

import { returnableItems } from '#/features/returns/returnable-items.ts'

describe('returnableItems', () => {
  test('every item on the bill can be chosen, with its full billed quantity', () => {
    const lines = [
      { itemId: 'cover', description: 'Cover', quantity: '3' },
      { itemId: 'phone', description: 'Phone', quantity: '1' },
      { itemId: 'phone', description: 'Phone', quantity: '1.5' },
    ]

    expect(
      returnableItems(lines).map(({ line, billed }) => [line.itemId, billed]),
    ).toEqual([
      ['cover', '3'],
      ['phone', '2.5'],
    ])
  })

  test('a bill still loading offers nothing', () => {
    expect(returnableItems(undefined)).toEqual([])
  })
})
