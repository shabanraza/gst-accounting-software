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
