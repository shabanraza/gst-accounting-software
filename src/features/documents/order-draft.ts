import Decimal from 'decimal.js'

export type OrderLineDraft = {
  key: string
  itemId: string
  quantity: string
  rate: string
}

export type OrderLineErrors = {
  item?: string
  quantity?: string
  rate?: string
}

export type OrderErrors = {
  party?: string
  lines: Record<string, OrderLineErrors>
}

function decimal(value: string): Decimal | null {
  const text = value.trim()
  return /^-?\d+(\.\d+)?$|^\.\d+$/.test(text) ? new Decimal(text) : null
}

export function lineAmount(line: OrderLineDraft): Decimal {
  const quantity = decimal(line.quantity)
  const rate = decimal(line.rate)
  return line.itemId && quantity && rate ? quantity.mul(rate) : new Decimal(0)
}

export function orderTotal(lines: Array<OrderLineDraft>): string {
  return lines
    .reduce((sum, line) => sum.plus(lineAmount(line)), new Decimal(0))
    .toFixed(2)
}

/** Every wrong field of a quotation or order, so all show at once. */
export function validateOrder(
  draft: { partyId: string; lines: Array<OrderLineDraft> },
  party: 'customer' | 'supplier',
): OrderErrors {
  const errors: OrderErrors = { lines: {} }
  if (!draft.partyId) errors.party = `Select a ${party}.`

  const filled = draft.lines.filter((line) => line.itemId)
  if (filled.length === 0 && draft.lines[0]) {
    errors.lines[draft.lines[0].key] = { item: 'Select an item.' }
  }
  for (const line of filled) {
    const problems: OrderLineErrors = {}
    if (!decimal(line.quantity)?.gt(0)) {
      problems.quantity = 'Enter a quantity above 0.'
    }
    if (!decimal(line.rate)?.gte(0))
      problems.rate = 'Enter a rate of 0 or more.'
    if (problems.quantity || problems.rate) errors.lines[line.key] = problems
  }
  return errors
}

export function hasOrderErrors(errors: OrderErrors) {
  return Boolean(errors.party) || Object.keys(errors.lines).length > 0
}
