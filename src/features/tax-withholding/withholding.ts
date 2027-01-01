import Decimal from 'decimal.js'

import { DomainError } from '#/lib/domain-error.ts'

/**
 * TDS and TCS. The business types the percent; no statutory rate or threshold
 * is built in.
 */

export class InvalidWithholdingError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidWithholdingError'
  }
}

export function withholdingRateProblem(value: string): string | null {
  const text = value.trim()
  if (!text) return null
  return /^\d{1,2}(\.\d{1,4})?$/.test(text)
    ? null
    : 'Enter a percent below 100, up to 4 decimals'
}

/** True when a rate was typed that takes something. */
export function hasWithholding(rate: string | null | undefined) {
  const text = rate?.trim()
  return Boolean(text) && !/^0*(\.0*)?$/.test(text as string)
}

export function computeWithholding(
  base: Decimal.Value,
  rate: string | null | undefined,
): { rate: string; amount: string } {
  const text = rate?.trim() ?? ''
  const problem = withholdingRateProblem(text)
  if (problem) throw new InvalidWithholdingError(problem)
  if (!hasWithholding(text)) return { rate: '0', amount: '0.00' }
  const amount = Decimal.max(0, base)
    .mul(text)
    .div(100)
    .toDecimalPlaces(2, Decimal.ROUND_HALF_UP)
  return { rate: new Decimal(text).toString(), amount: amount.toFixed(2) }
}
