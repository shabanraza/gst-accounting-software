import Decimal from 'decimal.js'

import { inBaseUnit } from '#/features/inventory/unit-conversion.ts'

/**
 * The items a bill or invoice can take back. A return is priced per item, so
 * an item billed on two lines is offered once with both quantities: in the
 * unit billed, or in the base unit when the lines used both.
 */
export const returnKey = (line: { itemId: string; batchNo?: string }) =>
  line.batchNo ? `${line.itemId}:${line.batchNo}` : line.itemId

export function returnableItems<
  T extends {
    itemId: string
    quantity: string
    unitFactor?: string
    batchNo?: string
  },
>(lines: Array<T> | undefined): Array<{ line: T; billed: string }> {
  const byItem = new Map<string, Array<T>>()
  // Each batch goes back on its own row, so its stock stays right.
  for (const line of lines ?? []) {
    const key = returnKey(line)
    byItem.set(key, [...(byItem.get(key) ?? []), line])
  }
  return [...byItem.values()].map((billedLines) => {
    const factorOf = (line: T) => line.unitFactor || '1'
    const first = billedLines[0]
    const mixed = billedLines.some((line) => factorOf(line) !== factorOf(first))
    const line = mixed
      ? (billedLines.find((entry) => factorOf(entry) === '1') ?? first)
      : first
    const total = billedLines.reduce(
      (sum, entry) =>
        sum.plus(
          mixed ? inBaseUnit(entry.quantity, entry.unitFactor) : entry.quantity,
        ),
      new Decimal(0),
    )
    return { line, billed: total.toString() }
  })
}
