import { describe, expect, test } from 'vitest'

import { createFinancialYear } from '#/features/companies/financial-year-service.ts'
import { InMemoryFinancialYearRepository } from '#/features/companies/financial-year-store.ts'
import { InMemoryDocumentSequenceRepository } from '#/features/documents/document-sequence-store.ts'
import {
  InMemoryItemRepository,
  InMemoryStockStore,
} from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import { recordStockMovement } from '#/features/inventory/stock-movement-service.ts'
import {
  cancelManufacture,
  listManufactures,
  postManufacture,
  scaledMaterials,
} from '#/features/inventory/manufacturing-service.ts'

const companyId = 'company-1'

async function context() {
  const financialYears = new InMemoryFinancialYearRepository()
  await createFinancialYear(financialYears, {
    companyId,
    startDate: '2026-04-01',
  })
  const items = new InMemoryItemRepository()
  const stock = new InMemoryStockStore()
  const add = async (name: string, quantity: string, value: string) => {
    const item = await createItem(items, {
      companyId,
      name,
      hsnCode: '5208',
      gstRate: '5.00',
      baseUnit: 'PCS',
      purchaseRate: '10.00',
      saleRate: '20.00',
      tracksInventory: true,
    })
    if (quantity !== '0') {
      await recordStockMovement(stock, stock, {
        companyId,
        itemId: item.id,
        movementType: 'purchase_in',
        quantity,
        unit: 'PCS',
        referenceType: 'purchase_bill',
        referenceId: 'bill-1',
        occurredOn: '2026-05-01',
        value,
      })
    }
    return item
  }
  const cloth = await add('Cloth', '10', '1000.00')
  const button = await add('Button', '100', '200.00')
  const shirt = await add('Shirt', '0', '0')
  const deps = {
    stock,
    items,
    financialYears,
    sequences: new InMemoryDocumentSequenceRepository(),
  }
  const on = async (id: string) => [
    await stock.getBalance(companyId, id),
    await stock.getValue(companyId, id),
  ]
  const make = (quantity = '4', clothUsed = '6') =>
    postManufacture(deps, {
      companyId,
      date: '2026-05-10',
      itemId: shirt.id,
      quantity,
      materials: [
        { itemId: cloth.id, quantity: clothUsed },
        { itemId: button.id, quantity: '20' },
      ],
    })
  return { deps, stock, cloth, button, shirt, on, make }
}

describe('manufacturing', () => {
  test('moves the cost of the materials into the finished item', async () => {
    const { deps, cloth, button, shirt, on, make } = await context()
    const entry = await make()

    expect(entry).toMatchObject({ documentNumber: 'MFG-0001', cost: '640.00' })
    expect(await on(cloth.id)).toEqual(['4', '400.00'])
    expect(await on(button.id)).toEqual(['80', '160.00'])
    expect(await on(shirt.id)).toEqual(['4', '640.00'])
    expect(await listManufactures(deps, companyId)).toMatchObject([
      {
        documentNumber: 'MFG-0001',
        itemId: shirt.id,
        quantity: '4',
        cost: '640.00',
        cancelled: false,
        materials: [
          { itemId: cloth.id, quantity: '6' },
          { itemId: button.id, quantity: '20' },
        ],
      },
    ])
  })

  test('posts nothing when any material is short', async () => {
    const { cloth, shirt, on, make } = await context()
    await expect(make('4', '11')).rejects.toThrow(
      'Insufficient stock for Cloth',
    )
    expect(await on(cloth.id)).toEqual(['10', '1000.00'])
    expect(await on(shirt.id)).toEqual(['0', '0.00'])
  })

  test('refuses the finished item as its own material and repeats', async () => {
    const { deps, cloth, shirt } = await context()
    const post = (materials: Array<{ itemId: string; quantity: string }>) =>
      postManufacture(deps, {
        companyId,
        date: '2026-05-10',
        itemId: shirt.id,
        quantity: '1',
        materials,
      })
    await expect(post([])).rejects.toThrow('Add at least one')
    await expect(post([{ itemId: shirt.id, quantity: '1' }])).rejects.toThrow(
      'its own raw material',
    )
    await expect(
      post([
        { itemId: cloth.id, quantity: '1' },
        { itemId: cloth.id, quantity: '1' },
      ]),
    ).rejects.toThrow('only once')
  })

  test('cancelling puts back the materials at their cost, once', async () => {
    const { deps, cloth, button, shirt, on, make } = await context()
    const { documentNumber } = await make()
    await cancelManufacture(deps, { companyId, documentNumber })

    expect(await on(cloth.id)).toEqual(['10', '1000.00'])
    expect(await on(button.id)).toEqual(['100', '200.00'])
    expect(await on(shirt.id)).toEqual(['0', '0.00'])
    expect(await listManufactures(deps, companyId)).toMatchObject([
      { cancelled: true },
    ])
    await expect(
      cancelManufacture(deps, { companyId, documentNumber }),
    ).rejects.toThrow('already cancelled')
  })

  test('cannot be cancelled once the finished stock is gone', async () => {
    const { deps, stock, shirt, make } = await context()
    const { documentNumber } = await make()
    await recordStockMovement(stock, stock, {
      companyId,
      itemId: shirt.id,
      movementType: 'sale_out',
      quantity: '1',
      unit: 'PCS',
      referenceType: 'sales_invoice',
      referenceId: 'sale-1',
      occurredOn: '2026-05-11',
    })
    await expect(
      cancelManufacture(deps, { companyId, documentNumber }),
    ).rejects.toThrow('Insufficient stock for Shirt')
  })

  test('scales the last recipe to the quantity being made', () => {
    expect(
      scaledMaterials(
        {
          quantity: '4',
          materials: [{ itemId: 'a', quantity: '6' }],
        },
        '10',
      ),
    ).toEqual([{ itemId: 'a', quantity: '15' }])
  })

  test('a material with no value does not block cancelling', async () => {
    const { deps, stock, cloth, button, shirt, on } = await context()
    await stock.setBalance(companyId, cloth.id, '10', '0.01')
    await stock.setBalance(companyId, button.id, '100', '0.00')
    const { documentNumber } = await postManufacture(deps, {
      companyId,
      date: '2026-05-10',
      itemId: shirt.id,
      quantity: '1',
      materials: [
        { itemId: cloth.id, quantity: '10' },
        { itemId: button.id, quantity: '1' },
      ],
    })
    await cancelManufacture(deps, { companyId, documentNumber })
    expect(await on(cloth.id)).toEqual(['10', '0.01'])
  })

  test('takes materials from batches in date only', async () => {
    const { deps, stock, shirt, on } = await context()
    const dye = await createItem(deps.items, {
      companyId,
      name: 'Dye',
      hsnCode: '3204',
      gstRate: '18.00',
      baseUnit: 'KG',
      purchaseRate: '10.00',
      saleRate: '20.00',
      tracksInventory: true,
      tracksBatch: true,
    })
    for (const [batchNo, expiryDate] of [
      ['OLD', '2026-04-30'],
      ['NEW', '2027-04-30'],
    ]) {
      await recordStockMovement(stock, stock, {
        companyId,
        itemId: dye.id,
        movementType: 'purchase_in',
        quantity: '2.5',
        unit: 'KG',
        referenceType: 'purchase_bill',
        referenceId: 'bill-2',
        occurredOn: '2026-04-01',
        value: '25.00',
        batchNo,
        expiryDate,
      })
    }
    const make = (quantity: string) =>
      postManufacture(deps, {
        companyId,
        date: '2026-05-10',
        itemId: shirt.id,
        quantity: '1',
        materials: [{ itemId: dye.id, quantity }],
      })
    await expect(make('3')).rejects.toThrow('batches in date')
    await make('2.5')
    const used = (await stock.listByCompanyId(companyId)).filter(
      (row) => row.referenceType === 'manufacture' && row.itemId === dye.id,
    )
    expect(used).toMatchObject([{ batchNo: 'NEW', quantity: '2.5' }])
    expect((await on(dye.id))[0]).toBe('2.5')
  })
})
