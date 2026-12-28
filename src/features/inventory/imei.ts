import { z } from 'zod'

export const imeisSchema = z
  .array(z.object({ imei1: z.string(), imei2: z.string().optional() }))
  .max(500)
  .nullable()
  .optional()
  .transform((value) => value ?? undefined)

/** 15 digits whose last is the Luhn check digit of the first 14. */
export function isValidImei(value: string): boolean {
  if (!/^\d{15}$/.test(value)) return false
  let sum = 0
  for (let index = 0; index < 15; index += 1) {
    let digit = Number(value[index])
    if (index % 2 === 1) digit = digit * 2 > 9 ? digit * 2 - 9 : digit * 2
    sum += digit
  }
  return sum % 10 === 0
}

/** The first 8 digits of an IMEI name the maker's model. */
const modelCode = (imei: string) => imei.slice(0, 8)

/**
 * The items a scanned IMEI could be, learned from handsets already entered.
 * One answer can be used as is; several need asking. `chosenItemId` is a phone
 * on the bill still waiting for its number.
 */
export function phonesForImei(
  imei: string,
  known: Array<{ itemId: string; imei1: string; imei2?: string }>,
  chosenItemId?: string,
): Array<string> {
  const learned = new Set(
    known
      .filter((unit) =>
        [unit.imei1, unit.imei2].some(
          (number) => number && modelCode(number) === modelCode(imei),
        ),
      )
      .map((unit) => unit.itemId),
  )
  if (!chosenItemId) return [...learned]
  if (learned.has(chosenItemId)) return [chosenItemId]
  return [chosenItemId, ...learned]
}
