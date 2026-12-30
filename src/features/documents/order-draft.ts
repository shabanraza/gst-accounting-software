import Decimal from 'decimal.js'

export type OrderLineDraft = {
  key: string
  itemId: string
  quantity: string
  rate: string
  discountPercent: string
  note: string
}

export type OrderLineErrors = {
  item?: string
  quantity?: string
  rate?: string
  discountPercent?: string
}

export type OrderErrors = {
  party?: string
  dueDate?: string
  lines: Record<string, OrderLineErrors>
}

function decimal(value: string): Decimal | null {
  const text = value.trim()
  return /^-?\d+(\.\d+)?$|^\.\d+$/.test(text) ? new Decimal(text) : null
}

/** Every wrong field of a quotation or order, so all show at once. */
export function validateOrder(
  draft: {
    partyId: string
    lines: Array<OrderLineDraft>
    date?: string
    dueDate?: string
  },
  party: 'customer' | 'supplier',
): OrderErrors {
  const errors: OrderErrors = { lines: {} }
  if (!draft.partyId) errors.party = `Select a ${party}.`

  if (draft.dueDate && draft.date && draft.dueDate < draft.date) {
    errors.dueDate = 'This is before the date of the paper.'
  }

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
    const discount = decimal(line.discountPercent || '0')
    if (!discount || discount.lt(0) || discount.gt(100)) {
      problems.discountPercent = 'Discount must be 0 to 100%.'
    }
    if (Object.keys(problems).length > 0) errors.lines[line.key] = problems
  }
  return errors
}

export function hasOrderErrors(errors: OrderErrors) {
  return (
    Boolean(errors.party || errors.dueDate) ||
    Object.keys(errors.lines).length > 0
  )
}
