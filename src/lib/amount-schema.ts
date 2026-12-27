import { z } from 'zod'

export const AMOUNT_MESSAGE =
  'Enter an amount in numbers only, like 250 or 250.50'

const AMOUNT_PATTERN = /^$|^[+-]?(\d+(\.\d*)?|\.\d+)$/

/** Characters a person may have typed so far, e.g. "-" or "12." on the way to a number. */
const AMOUNT_TYPING_PATTERN = /^[+-]?\d*\.?\d*$/

/** Blank counts as zero; anything else must be plain digits. */
export function isValidAmount(value: string) {
  return AMOUNT_PATTERN.test(value)
}

/** Whether a keystroke or paste should be kept while the field is being filled in. */
export function isAmountTyping(value: string) {
  return AMOUNT_TYPING_PATTERN.test(value)
}

/**
 * An optional money amount typed into a form. Blank is allowed (it counts as
 * zero); anything else must be plain digits so the decimal maths never throws.
 */
export const amountSchema = z
  .string()
  .regex(AMOUNT_PATTERN, { message: AMOUNT_MESSAGE })
  .optional()

export const UNSIGNED_NUMBER_MESSAGE = 'Enter a number only, like 250 or 250.50'

/** A rate or factor kept as text: blank, or plain digits that can't be negative. */
export const unsignedNumberSchema = z
  .string()
  .trim()
  .regex(/^$|^(\d+(\.\d*)?|\.\d+)$/, { message: UNSIGNED_NUMBER_MESSAGE })
