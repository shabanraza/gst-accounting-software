import { describe, expect, test } from 'vitest'

import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createItem, deleteItem } from '#/features/inventory/item-service.ts'
import { recordStockMovement } from '#/features/inventory/stock-movement-service.ts'

const phone = {
  companyId: 'company-1',
  name: 'Phone',
  hsnCode: '8517',
  gstRate: '18.00',
  baseUnit: 'Nos',
  purchaseRate: '8000.00',
  saleRate: '9000.00',
  tracksInventory: true,
}

async function context() {
  const items = new InMemoryItemRepository()
  const stock = new InMemoryStockStore()
  const item = await createItem(items, phone)
  return { items, stock, item }
}

describe('deleteItem', () => {
  test('removes an item that was never used', async () => {
    const { items, stock, item } = await context()

    await deleteItem({ items, stock }, 'company-1', item.id)

    expect(await items.listByCompanyId('company-1')).toEqual([])
  })

  test('refuses an item with stock movements', async () => {
    const { items, stock, item } = await context()
    await recordStockMovement(stock, stock, {
      companyId: 'company-1',
      itemId: item.id,
      movementType: 'opening',
      quantity: '2',
      unit: 'Nos',
      referenceType: 'item_opening',
      referenceId: item.id,
      occurredOn: '2026-04-01',
    })

    await expect(
      deleteItem({ items, stock }, 'company-1', item.id),
    ).rejects.toThrow('Phone has stock or bills against it')
    expect(await items.findById(item.id)).not.toBeNull()
  })

  test('refuses an item that a running recurring invoice bills', async () => {
    const { items, stock, item } = await context()
    const recurring = {
      listByCompanyId: async () => [
        { status: 'paused', template: { lines: [{ itemId: item.id }] } },
      ],
    }

    await expect(
      deleteItem({ items, stock, recurring }, 'company-1', item.id),
    ).rejects.toThrow('recurring invoice')
  })

  test('ignores recurring invoices that have ended', async () => {
    const { items, stock, item } = await context()
    const recurring = {
      listByCompanyId: async () => [
        { status: 'ended', template: { lines: [{ itemId: item.id }] } },
      ],
    }

    await deleteItem({ items, stock, recurring }, 'company-1', item.id)

    expect(await items.findById(item.id)).toBeNull()
  })

  test("does not delete another company's item", async () => {
    const { items, stock, item } = await context()

    await expect(
      deleteItem({ items, stock }, 'company-2', item.id),
    ).rejects.toThrow('Item not found')
  })
})
