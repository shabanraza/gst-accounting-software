import { describe, expect, test } from 'vitest'

import { InMemoryItemRepository } from '#/features/inventory/inventory-store.ts'
import { createItem, updateItem } from '#/features/inventory/item-service.ts'

const input = {
  companyId: 'company-1',
  name: 'Cotton Shirting',
  hsnCode: '5208',
  gstRate: '5.00',
  baseUnit: 'Meter',
  purchaseRate: '100.00',
  saleRate: '120.00',
  tracksInventory: true,
}

const message = 'An item with this name already exists.'

describe('item names', () => {
  test('rejects a second item with the same name in a company', async () => {
    const repository = new InMemoryItemRepository()
    await createItem(repository, input)

    await expect(
      createItem(repository, { ...input, name: '  Cotton   Shirting ' }),
    ).rejects.toThrow(message)
    await expect(
      repository.listByCompanyId('company-1'),
    ).resolves.toHaveLength(1)
  })

  test('allows the same name in another company', async () => {
    const repository = new InMemoryItemRepository()
    await createItem(repository, input)

    await expect(
      createItem(repository, { ...input, companyId: 'company-2' }),
    ).resolves.toMatchObject({ name: 'Cotton Shirting' })
  })

  test("rejects renaming an item to another item's name", async () => {
    const repository = new InMemoryItemRepository()
    await createItem(repository, input)
    const other = await createItem(repository, { ...input, name: 'Linen' })

    await expect(
      updateItem(repository, { ...input, itemId: other.id }),
    ).rejects.toThrow(message)
  })

  test('lets an item keep its own name when edited', async () => {
    const repository = new InMemoryItemRepository()
    const item = await createItem(repository, input)

    await expect(
      updateItem(repository, { ...input, itemId: item.id, saleRate: '130.00' }),
    ).resolves.toMatchObject({ saleRate: '130.00' })
  })
})
