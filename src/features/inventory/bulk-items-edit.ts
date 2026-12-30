import {
  bulkCellProblem,
  normalizeBulkCell,
} from '#/features/inventory/bulk-items-service.ts'

import type {
  BulkItemField,
  BulkItemPatch,
} from '#/features/inventory/bulk-items-service.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

/** What was typed, by item and column. */
export type BulkEdits = Record<string, BulkItemPatch | undefined>

/** A saved value as the table shows it; a zero that means "none" is blank. */
export function savedCell(item: ItemRecord, field: BulkItemField): string {
  const value = item[field] ?? ''
  if (field === 'itemGroup') return value
  if (field === 'hsnCode') return value === '0000' ? '' : value
  if (field === 'gstRate') return String(Number(value))
  return Number(value) > 0 ? value : ''
}

export function cellValue(
  item: ItemRecord,
  field: BulkItemField,
  edits: BulkEdits,
): string {
  return edits[item.id]?.[field] ?? savedCell(item, field)
}

function sameValue(field: BulkItemField, left: string, right: string) {
  if (left.trim() === right.trim()) return true
  if (bulkCellProblem(field, left) || bulkCellProblem(field, right)) {
    return false
  }
  return normalizeBulkCell(field, left) === normalizeBulkCell(field, right)
}

/** Records a typed cell, or forgets it when it is back to the saved value. */
export function editCell(
  edits: BulkEdits,
  item: ItemRecord,
  field: BulkItemField,
  value: string,
): BulkEdits {
  const { [field]: _old, ...rest } = edits[item.id] ?? {}
  // Text that only differs in form, like "250." while typing, is kept.
  if (value !== savedCell(item, field)) {
    return { ...edits, [item.id]: { ...rest, [field]: value } }
  }
  const { [item.id]: _gone, ...others } = edits
  return Object.keys(rest).length > 0 ? { ...others, [item.id]: rest } : others
}

export function cellProblem(
  item: ItemRecord,
  field: BulkItemField,
  edits: BulkEdits,
): string | null {
  const patch = edits[item.id]
  if (!patch) return null
  const typed = patch[field]
  if (typed !== undefined) {
    const problem = bulkCellProblem(field, typed)
    if (problem) return problem
  }
  if (
    field === 'wholesaleMinQuantity' &&
    Number(cellValue(item, 'wholesaleRate', edits)) > 0 &&
    !(Number(cellValue(item, field, edits)) > 0)
  ) {
    return 'Enter the quantity the wholesale price starts from'
  }
  return null
}

/** The cells whose value really differs from what is saved. */
export function bulkChanges(
  items: Array<ItemRecord>,
  edits: BulkEdits,
): Array<{ itemId: string; patch: BulkItemPatch }> {
  return items.flatMap((item) => {
    const patch: BulkItemPatch = {}
    for (const [key, value] of Object.entries(edits[item.id] ?? {})) {
      const field = key as BulkItemField
      if (!sameValue(field, value, savedCell(item, field))) patch[field] = value
    }
    return Object.keys(patch).length > 0 ? [{ itemId: item.id, patch }] : []
  })
}
