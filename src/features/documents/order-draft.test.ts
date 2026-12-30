import { describe, expect, it } from 'vitest'

import { orderTotal, validateOrder } from '#/features/documents/order-draft.ts'

const line = (overrides = {}) => ({
  key: 'a',
  itemId: 'item',
  quantity: '2',
  rate: '10.50',
  ...overrides,
})

describe('validateOrder', () => {
  it('accepts a complete order and ignores blank rows', () => {
    expect(
      validateOrder(
        { partyId: 'p', lines: [line(), line({ key: 'b', itemId: '' })] },
        'customer',
      ),
    ).toEqual({ lines: {} })
  })

  it('names every wrong field', () => {
    expect(
      validateOrder(
        {
          partyId: '',
          lines: [
            line({ quantity: '0' }),
            line({ key: 'b', rate: '-1' }),
            line({ key: 'c', quantity: 'x', rate: '' }),
          ],
        },
        'supplier',
      ),
    ).toEqual({
      party: 'Select a supplier.',
      lines: {
        a: { quantity: 'Enter a quantity above 0.' },
        b: { rate: 'Enter a rate of 0 or more.' },
        c: {
          quantity: 'Enter a quantity above 0.',
          rate: 'Enter a rate of 0 or more.',
        },
      },
    })
  })

  it('asks for an item when no row has one', () => {
    expect(
      validateOrder({ partyId: 'p', lines: [line({ itemId: '' })] }, 'customer')
        .lines,
    ).toEqual({ a: { item: 'Select an item.' } })
  })
})

describe('orderTotal', () => {
  it('adds up without rounding errors and skips unusable rows', () => {
    expect(
      orderTotal([
        line({ quantity: '3', rate: '0.10' }),
        line({ quantity: 'x' }),
        line({ itemId: '' }),
      ]),
    ).toBe('0.30')
  })
})
