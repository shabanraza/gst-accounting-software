import { describe, expect, it } from 'vitest'

import {
  billLineExtras,
  billLineText,
  suppliedQuantity,
} from '#/features/documents/bill-line-extras.ts'

describe('suppliedQuantity', () => {
  it('adds the free goods to what was billed', () => {
    expect(suppliedQuantity({ quantity: '10', freeQuantity: '1.5' })).toBe(
      '11.5',
    )
    expect(suppliedQuantity({ quantity: '10' })).toBe('10')
  })
})

describe('billLineExtras', () => {
  it('keeps the note and free quantity, tidied', () => {
    expect(billLineExtras({ note: ' Black ', freeQuantity: '2.0' })).toEqual({
      note: 'Black',
      freeQuantity: '2',
    })
    expect(billLineExtras({})).toEqual({ note: '', freeQuantity: '0' })
  })

  it('refuses a negative or unreadable free quantity', () => {
    expect(() => billLineExtras({ freeQuantity: '-1' })).toThrow(/free/i)
    expect(() => billLineExtras({ freeQuantity: 'two' })).toThrow(/free/i)
  })

  it('refuses free handsets, which each need their own number', () => {
    expect(() =>
      billLineExtras({ freeQuantity: '1', imeis: [{ imei1: '1' }] }),
    ).toThrow(/IMEI/)
  })
})

describe('billLineText', () => {
  it('prints the note and the free goods under the item', () => {
    expect(
      billLineText({
        description: 'Phone cover',
        unit: 'PCS',
        note: 'Black',
        freeQuantity: '2',
      }),
    ).toBe('Phone cover\nBlack\nFree: 2 PCS')
    expect(billLineText({ description: 'Phone cover', unit: 'PCS' })).toBe(
      'Phone cover',
    )
  })
})
