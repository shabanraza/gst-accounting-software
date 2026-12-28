import Decimal from 'decimal.js'

/**
 * The items a bill or invoice can take back. A return is priced per item, so
 * an item billed on two lines is offered once with both quantities.
 */
export function returnableItems<T extends { itemId: string; quantity: string }>(
  lines: Array<T> | undefined,
): Array<{ line: T; billed: string }> {
  const byItem = new Map<string, { line: T; billed: string }>()
  for (const line of lines ?? []) {
    const known = byItem.get(line.itemId)
    byItem.set(line.itemId, {
      line: known?.line ?? line,
      billed: new Decimal(known?.billed ?? 0).plus(line.quantity).toString(),
    })
  }
  return [...byItem.values()]
}
