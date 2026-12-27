import { describe, expect, test } from 'vitest'

import { QUANTITY_MESSAGE, quantitySchema } from '#/lib/quantity-schema.ts'

describe('quantitySchema', () => {
  test.each(['', '0', '50', '12.5', '0.125', ' 50 '])('accepts %j', (value) => {
    expect(quantitySchema.safeParse(value).success).toBe(true)
  })

  test.each(['50 BOX', '50box', 'abc', '1,000', '1e3', '-5', '1.2345', '.'])(
    'refuses %j with a readable message',
    (value) => {
      const result = quantitySchema.safeParse(value)
      expect(result.error?.issues[0]?.message).toBe(QUANTITY_MESSAGE)
    },
  )
})
