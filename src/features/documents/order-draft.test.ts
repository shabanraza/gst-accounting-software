import { describe, expect, it } from 'vitest'

import { validateOrder } from '#/features/documents/order-draft.ts'

const line = (overrides = {}) => ({
  key: 'a',
  itemId: 'item',
  quantity: '2',
  rate: '10.50',
  discountPercent: '',
  note: '',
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

it('refuses a discount above 100% and a due date before the paper', () => {
  expect(
    validateOrder(
      {
        partyId: 'p',
        date: '2026-12-30',
        dueDate: '2026-12-29',
        lines: [line({ discountPercent: '101' })],
      },
      'customer',
    ),
  ).toEqual({
    dueDate: 'This is before the date of the paper.',
    lines: { a: { discountPercent: 'Discount must be 0 to 100%.' } },
  })
})
