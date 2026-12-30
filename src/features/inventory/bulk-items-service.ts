import Decimal from 'decimal.js'

import {
  ItemNotFoundError,
  deleteItem,
} from '#/features/inventory/item-service.ts'
import { DomainError } from '#/lib/domain-error.ts'

import type {
  DeleteItemDependencies,
  ItemRecord,
  ItemRepository,
} from '#/features/inventory/item-service.ts'

export const bulkItemFields = [
  'saleRate',
  'purchaseRate',
  'mrp',
  'wholesaleRate',
  'wholesaleMinQuantity',
  'gstRate',
  'hsnCode',
  'itemGroup',
  'reorderLevel',
] as const

export type BulkItemField = (typeof bulkItemFields)[number]
export type BulkItemPatch = Partial<Record<BulkItemField, string>>

/** An HSN/SAC code is 4, 6 or 8 digits. */
export function hsnProblem(value: string, required = true): string | null {
  const text = value.trim()
  if (!text) return required ? 'Enter the HSN code' : null
  return /^(\d{4}|\d{6}|\d{8})$/.test(text) ? null : 'Use 4, 6 or 8 digits'
}

/** What is wrong with one typed cell, or null. */
export function bulkCellProblem(
  field: BulkItemField,
  value: string,
): string | null {
  const text = value.trim()
  switch (field) {
    case 'itemGroup':
      return text.length > 60 ? 'Use at most 60 characters' : null
    case 'hsnCode':
      return hsnProblem(text)
    case 'gstRate':
      return /^\d{1,2}(\.\d{1,2})?$/.test(text) && Number(text) <= 40
        ? null
        : 'Enter a GST rate from 0 to 40'
    case 'reorderLevel':
    case 'wholesaleMinQuantity':
      return !text || /^\d{1,9}(\.\d{1,3})?$/.test(text)
        ? null
        : 'Use a number, like 5'
    default:
      return !text || /^\d{1,12}(\.\d{1,2})?$/.test(text)
        ? null
        : 'Use numbers only, like 250 or 250.50'
  }
}

/** The form a typed cell is saved in. */
export function normalizeBulkCell(field: BulkItemField, value: string): string {
  const text = value.trim()
  switch (field) {
    case 'itemGroup':
      return text.replace(/\s+/g, ' ')
    case 'hsnCode':
      return text
    case 'reorderLevel':
    case 'wholesaleMinQuantity':
      return new Decimal(text || '0').toString()
    default:
      return new Decimal(text || '0').toFixed(2)
  }
}

export class BulkItemUpdateError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'BulkItemUpdateError'
  }
}

/**
 * Changes many items at once. Every cell of every item is checked before the
 * first write, so one wrong value saves nothing.
 */
export async function bulkUpdateItems(
  items: ItemRepository,
  input: {
    companyId: string
    changes: Array<{ itemId: string; patch: BulkItemPatch }>
  },
): Promise<Array<{ before: ItemRecord; after: ItemRecord }>> {
  const byId = new Map(
    (await items.listByCompanyId(input.companyId)).map((item) => [
      item.id,
      item,
    ]),
  )
  const planned = input.changes.map(({ itemId, patch }) => {
    const before = byId.get(itemId)
    if (!before) throw new ItemNotFoundError(itemId)
    const after: ItemRecord = { ...before }
    for (const field of bulkItemFields) {
      const value = patch[field]
      if (value === undefined) continue
      const problem = bulkCellProblem(field, value)
      if (problem) {
        throw new BulkItemUpdateError(
          `${before.name}: ${problem}. Nothing was saved.`,
        )
      }
      after[field] = normalizeBulkCell(field, value)
    }
    if (
      Number(after.wholesaleRate ?? 0) > 0 &&
      !(Number(after.wholesaleMinQuantity ?? 0) > 0)
    ) {
      throw new BulkItemUpdateError(
        `${before.name}: Enter the wholesale minimum quantity. Nothing was saved.`,
      )
    }
    return { before, after }
  })

  const saved: Array<{ before: ItemRecord; after: ItemRecord }> = []
  for (const { before, after } of planned) {
    saved.push({ before, after: await items.update(after) })
  }
  return saved
}

export async function setItemsActive(
  items: ItemRepository,
  input: { companyId: string; itemIds: Array<string>; isActive: boolean },
): Promise<Array<ItemRecord>> {
  const byId = new Map(
    (await items.listByCompanyId(input.companyId)).map((item) => [
      item.id,
      item,
    ]),
  )
  const chosen = input.itemIds.map((itemId) => {
    const item = byId.get(itemId)
    if (!item) throw new ItemNotFoundError(itemId)
    return item
  })
  const changed: Array<ItemRecord> = []
  for (const item of chosen) {
    if ((item.isActive ?? true) === input.isActive) continue
    changed.push(await items.update({ ...item, isActive: input.isActive }))
  }
  return changed
}

/**
 * Deletes the items nothing refers to and names the ones that have to stay,
 * with the reason for each.
 */
export async function bulkDeleteItems(
  deps: DeleteItemDependencies,
  companyId: string,
  itemIds: Array<string>,
): Promise<{
  deleted: Array<ItemRecord>
  kept: Array<{ itemId: string; reason: string }>
}> {
  // Read once; deleting an item with no history does not change either list.
  const movements = deps.stock.listByCompanyId(companyId)
  const schedules = deps.recurring?.listByCompanyId(companyId)
  const cached: DeleteItemDependencies = {
    items: deps.items,
    stock: { listByCompanyId: () => movements },
    recurring: schedules && { listByCompanyId: () => schedules },
  }
  const deleted: Array<ItemRecord> = []
  const kept: Array<{ itemId: string; reason: string }> = []
  for (const itemId of itemIds) {
    try {
      deleted.push(await deleteItem(cached, companyId, itemId))
    } catch (error) {
      if (!(error instanceof DomainError)) throw error
      kept.push({ itemId, reason: error.message })
    }
  }
  return { deleted, kept }
}
