import { describe, expect, test } from 'vitest'

import { amountSchema } from '#/lib/amount-schema.ts'

describe('amountSchema', () => {
  test.each(['', '0', '0.00', '12.5', '-3.25', '+4', '1000'])(
    'accepts %j',
    (value) => {
      expect(amountSchema.safeParse(value).success).toBe(true)
    },
  )

  test('treats a missing amount as fine', () => {
    expect(amountSchema.safeParse(undefined).success).toBe(true)
  })

  test.each(['2%', 'abc', '1,000', '1e3', ' 5 ', '--2'])(
    'refuses %j with a readable message instead of a crash',
    (value) => {
      const result = amountSchema.safeParse(value)
      expect(result.success).toBe(false)
      if (!result.success) {
        expect(result.error.issues[0]?.message).toBe(
          'Enter an amount in numbers only, like 250 or 250.50',
        )
      }
    },
  )
})

describe('amountSchema signs', () => {
  test.each(['-', '+', '.'])('refuses a bare %j', (value) => {
    expect(amountSchema.safeParse(value).success).toBe(false)
  })
})
