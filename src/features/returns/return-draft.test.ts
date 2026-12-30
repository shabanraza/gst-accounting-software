import { describe, expect, it } from 'vitest'

import { validateReturnLines } from '#/features/returns/return-draft.ts'

const lines = [
  { itemId: 'a', billed: '5' },
  { itemId: 'b', billed: '2.5' },
]

describe('validateReturnLines', () => {
  it('takes only the items that got a quantity', () => {
    expect(validateReturnLines(lines, { a: '2', b: '' })).toEqual({
      returning: [{ itemId: 'a', quantity: '2' }],
      errors: {},
    })
  })

  it('refuses more than was billed and unusable numbers', () => {
    expect(validateReturnLines(lines, { a: '6', b: 'x' })).toEqual({
      returning: [],
      errors: {
        a: 'Only 5 on this bill.',
        b: 'Enter a quantity above 0.',
      },
    })
  })

  it('asks for a quantity when every row is blank or zero', () => {
    expect(validateReturnLines(lines, { a: '0' })).toEqual({
      returning: [],
      errors: { a: 'Enter how many came back.' },
    })
  })
})
