import { beforeEach, describe, expect, test } from 'vitest'

import {
  bulkCellProblem,
  bulkDeleteItems,
  bulkUpdateItems,
  setItemsActive,
} from '#/features/inventory/bulk-items-service.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import { recordStockMovement } from '#/features/inventory/stock-movement-service.ts'

import type { ItemRecord } from '#/features/inventory/item-service.ts'

const companyId = crypto.randomUUID()
let items: InMemoryItemRepository
let cotton: ItemRecord
let silk: ItemRecord

beforeEach(async () => {
  items = new InMemoryItemRepository()
  const base = {
    companyId,
    hsnCode: '5208',
    gstRate: '5.00',
    baseUnit: 'Meter',
    purchaseRate: '80.00',
    saleRate: '100.00',
    tracksInventory: true,
  }
  cotton = await createItem(items, { ...base, name: 'Cotton' })
  silk = await createItem(items, { ...base, name: 'Silk' })
})

describe('bulk item update', () => {
  test('saves every change, normalised', async () => {
    await bulkUpdateItems(items, {
      companyId,
      changes: [
        { itemId: cotton.id, patch: { saleRate: '120.5', reorderLevel: '' } },
        { itemId: silk.id, patch: { itemGroup: '  Fine   silk ' } },
      ],
    })
    expect((await items.findById(cotton.id))?.saleRate).toBe('120.50')
    expect((await items.findById(cotton.id))?.reorderLevel).toBe('0')
    expect((await items.findById(silk.id))?.itemGroup).toBe('Fine silk')
  })

  test('one wrong cell saves nothing', async () => {
    await expect(
      bulkUpdateItems(items, {
        companyId,
        changes: [
          { itemId: cotton.id, patch: { saleRate: '120' } },
          { itemId: silk.id, patch: { hsnCode: '52' } },
        ],
      }),
    ).rejects.toThrow('Silk: Use 4, 6 or 8 digits')
    expect((await items.findById(cotton.id))?.saleRate).toBe('100.00')
  })

  test("another company's item is refused", async () => {
    await expect(
      bulkUpdateItems(items, {
        companyId: crypto.randomUUID(),
        changes: [{ itemId: cotton.id, patch: { saleRate: '1' } }],
      }),
    ).rejects.toThrow('Item not found')
  })

  test('checks each kind of cell', () => {
    expect(bulkCellProblem('gstRate', '55')).toBeTruthy()
    expect(bulkCellProblem('gstRate', '18.00')).toBeNull()
    expect(bulkCellProblem('mrp', '-4')).toBeTruthy()
    expect(bulkCellProblem('mrp', '')).toBeNull()
    expect(bulkCellProblem('reorderLevel', '2.5')).toBeNull()
  })
})

describe('bulk activate and delete', () => {
  test('makes items inactive and active again, reporting only changes', async () => {
    const itemIds = [cotton.id, silk.id]
    expect(
      await setItemsActive(items, {
        companyId,
        itemIds: [silk.id],
        isActive: false,
      }),
    ).toHaveLength(1)
    expect((await items.findById(silk.id))?.isActive).toBe(false)
    expect(
      await setItemsActive(items, { companyId, itemIds, isActive: true }),
    ).toHaveLength(1)
  })

  test('deletes what it can and says why the rest stayed', async () => {
    const stock = new InMemoryStockStore()
    await recordStockMovement(stock, stock, {
      companyId,
      itemId: silk.id,
      movementType: 'opening',
      quantity: '1',
      unit: 'Meter',
      referenceType: 'item_opening',
      referenceId: silk.id,
      occurredOn: '2026-04-01',
      value: '80.00',
    })
    const result = await bulkDeleteItems({ items, stock }, companyId, [
      cotton.id,
      silk.id,
    ])
    expect(result.deleted.map((item) => item.name)).toEqual(['Cotton'])
    expect(result.kept).toEqual([
      {
        itemId: silk.id,
        reason: expect.stringContaining('Silk has stock or bills') as string,
      },
    ])
    expect(await items.listByCompanyId(companyId)).toHaveLength(1)
  })
})
