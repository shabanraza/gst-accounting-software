import { z } from 'zod'

/**
 * An optional money amount typed into a form. Blank is allowed (it counts as
 * zero); anything else must be plain digits so the decimal maths never throws.
 */
export const amountSchema = z
  .string()
  .regex(/^[+-]?(\d+(\.\d*)?|\.\d+)?$/, {
    message: 'Enter an amount in numbers only, like 250 or 250.50',
  })
  .optional()
