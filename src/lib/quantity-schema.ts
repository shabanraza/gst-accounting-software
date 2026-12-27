import { z } from 'zod'

export const QUANTITY_MESSAGE =
  'Enter a quantity in numbers only, like 50 or 12.5 (up to 3 decimals)'

/** Blank, or the plain non-negative number that stock movements accept. */
export const quantitySchema = z
  .string()
  .trim()
  .regex(/^$|^\d+(\.\d{1,3})?$/, { message: QUANTITY_MESSAGE })
