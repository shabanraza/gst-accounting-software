import Decimal from 'decimal.js'

/** The items being returned, and what is wrong with the typed quantities. */
export function validateReturnLines(
  lines: Array<{ itemId: string; billed: string }>,
  quantities: Partial<Record<string, string>>,
): {
  returning: Array<{ itemId: string; quantity: string }>
  errors: Partial<Record<string, string>>
} {
  const returning: Array<{ itemId: string; quantity: string }> = []
  const errors: Partial<Record<string, string>> = {}
  for (const { itemId, billed } of lines) {
    const typed = quantities[itemId]?.trim() ?? ''
    if (!typed || /^0*\.?0*$/.test(typed)) continue
    if (!/^(\d+\.?\d*|\.\d+)$/.test(typed)) {
      errors[itemId] = 'Enter a quantity above 0.'
    } else if (new Decimal(typed).gt(billed)) {
      errors[itemId] = `Only ${billed} on this bill.`
    } else {
      returning.push({ itemId, quantity: new Decimal(typed).toString() })
    }
  }
  const first = lines.at(0)
  if (first && returning.length === 0 && Object.keys(errors).length === 0) {
    errors[first.itemId] = 'Enter how many came back.'
  }
  return { returning, errors }
}

/** The typed reason of a return; a note saved without one has a stock text. */
export function returnReason(note: { narration: string }) {
  return /^(Sales return for invoice|Purchase return for bill) /.test(
    note.narration,
  )
    ? ''
    : note.narration
}
