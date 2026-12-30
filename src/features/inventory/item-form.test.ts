import { describe, expect, test } from 'vitest'

import {
  itemFormProblems,
  itemFormToInput,
  itemToForm,
  newItemForm,
} from '#/features/inventory/item-form.ts'
import { InMemoryItemRepository } from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'

async function savedItem() {
  return createItem(new InMemoryItemRepository(), {
    companyId: 'company-1',
    name: 'Phone cover',
    barcode: '8901234567890',
    itemGroup: 'Covers',
    hsnCode: '3926',
    gstRate: '12.00',
    baseUnit: 'Piece',
    purchaseRate: '40.00',
    saleRate: '99.00',
    saleRateInclusive: true,
    tracksInventory: true,
  })
}

const context = { items: [], needsHsn: true }

function problems(
  values: Partial<ReturnType<typeof newItemForm>>,
  extra: Partial<Parameters<typeof itemFormProblems>[1]> = {},
) {
  const all = itemFormProblems(
    { ...newItemForm([]), name: 'New', hsnCode: '3926', ...values },
    { ...context, ...extra },
  )
  return Object.fromEntries(Object.entries(all).filter(([, text]) => text))
}

describe('item form', () => {
  test('a new item starts from the last one added', async () => {
    expect(newItemForm([await savedItem()])).toMatchObject({
      name: '',
      itemGroup: 'Covers',
      gstRate: '12.00',
      baseUnit: 'Piece',
      saleRateInclusive: true,
    })
  })

  test('editing without changes saves the same values', async () => {
    const item = await savedItem()
    const { name, ...rest } = itemFormToInput(itemToForm(item))
    expect(name).toBe(item.name)
    for (const [field, value] of Object.entries(rest)) {
      expect([field, item[field as keyof typeof item] ?? false]).toEqual([
        field,
        value,
      ])
    }
  })

  test('a service keeps no stock details', () => {
    expect(
      itemFormToInput({
        ...newItemForm([]),
        isService: true,
        tracksImei: true,
        reorderLevel: '5',
        location: 'Rack',
      }),
    ).toMatchObject({
      tracksInventory: false,
      tracksImei: false,
      reorderLevel: '0',
      location: '',
      hsnCode: '0000',
    })
  })

  test('accepts a plain item', () => {
    expect(problems({})).toEqual({})
    expect(problems({ hsnCode: '' }, { needsHsn: false })).toEqual({})
  })

  test('asks for the SAC code of a service', () => {
    expect(problems({ hsnCode: '', isService: true })).toEqual({
      'item-hsn': 'Enter the SAC code',
    })
  })

  test('names the item already using the name or barcode', async () => {
    const item = await savedItem()
    expect(
      problems(
        { name: ' phone  COVER', barcode: '8901234567890' },
        { items: [item] },
      ),
    ).toEqual({
      'item-name': 'An item with this name already exists',
      'item-barcode': 'Already used by Phone cover',
    })
    expect(
      problems({ name: 'Phone cover' }, { items: [item], itemId: item.id }),
    ).toEqual({})
  })

  test('checks numbers', () => {
    expect(
      Object.keys(
        problems({
          saleRate: '12a',
          purchaseRate: '-1',
          saleDiscountPercent: '101',
          wholesaleRate: '90',
          alternateUnit: 'Box',
          reorderLevel: '1.2345',
        }),
      ),
    ).toEqual([
      'item-sale',
      'item-pur',
      'item-discount',
      'item-wholesale-min',
      'item-reorder',
      'item-conv',
    ])
  })
})
