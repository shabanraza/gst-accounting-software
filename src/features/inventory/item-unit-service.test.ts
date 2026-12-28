import { describe, expect, test } from 'vitest'

import { InMemoryItemUnitRepository } from '#/features/inventory/item-unit-store.ts'
import {
  isValidImei,
  registerHandsets,
  releaseSoldHandsets,
  returnHandsetsFromCustomer,
  returnHandsetsToSupplier,
  sellHandsets,
} from '#/features/inventory/item-unit-service.ts'

const A = '490154203237518'
const B = '356938035643809'
const C = '352099001761481'

const phone = {
  id: 'item-1',
  companyId: 'company-1',
  name: 'Phone',
  tracksImei: true,
  baseUnit: 'Nos',
}
const cover = { ...phone, id: 'item-2', name: 'Cover', tracksImei: false }
const line = { quantity: '1', unit: 'Nos' }

async function stocked() {
  const units = new InMemoryItemUnitRepository()
  await registerHandsets(units, phone, {
    quantity: '2',
    unit: 'Nos',
    imeis: [{ imei1: A, imei2: B }, { imei1: C }],
    purchaseBillId: 'bill-1',
  })
  return units
}

describe('isValidImei', () => {
  test('accepts 15 digits with a correct check digit only', () => {
    expect(isValidImei(A)).toBe(true)
    expect(isValidImei('490154203237519')).toBe(false)
    expect(isValidImei('49015420323751')).toBe(false)
    expect(isValidImei('ABCDEFGHIJKLMNO')).toBe(false)
  })
})

describe('registerHandsets', () => {
  test('keeps one in-stock record per handset', async () => {
    const units = await stocked()

    const rows = await units.listByCompanyId('company-1')

    expect(rows.map((row) => [row.imei1, row.imei2, row.status])).toEqual([
      [A, B, 'in_stock'],
      [C, '', 'in_stock'],
    ])
  })

  test('needs one handset per piece, in the main unit', async () => {
    const units = new InMemoryItemUnitRepository()

    await expect(
      registerHandsets(units, phone, {
        quantity: '2',
        unit: 'Nos',
        imeis: [{ imei1: A }],
      }),
    ).rejects.toThrow('Phone: enter IMEI numbers for all 2 handsets')
    await expect(
      registerHandsets(units, phone, {
        quantity: '1',
        unit: 'Box',
        imeis: [{ imei1: A }],
      }),
    ).rejects.toThrow('bill it in Nos')
  })

  test('refuses a wrong IMEI and one already recorded in either slot', async () => {
    const units = await stocked()

    await expect(
      registerHandsets(units, phone, {
        ...line,
        imeis: [{ imei1: '123456789012345' }],
      }),
    ).rejects.toThrow('123456789012345 is not a valid IMEI')
    await expect(
      registerHandsets(units, phone, { ...line, imeis: [{ imei1: B }] }),
    ).rejects.toThrow(`IMEI ${B} is already recorded`)
    await expect(
      registerHandsets(new InMemoryItemUnitRepository(), phone, {
        ...line,
        imeis: [{ imei1: A, imei2: A }],
      }),
    ).rejects.toThrow('entered twice')
  })

  test('ignores items without IMEI tracking, and refuses numbers for them', async () => {
    const units = new InMemoryItemUnitRepository()

    expect(await registerHandsets(units, cover, line)).toEqual([])
    await expect(
      registerHandsets(units, cover, { ...line, imeis: [{ imei1: A }] }),
    ).rejects.toThrow('does not track IMEI')
  })
})

describe('selling and returning', () => {
  test('sells by either IMEI and returns both numbers', async () => {
    const units = await stocked()

    const sold = await sellHandsets(units, phone, {
      ...line,
      imeis: [{ imei1: B }],
      salesInvoiceId: 'inv-1',
    })

    expect(sold).toEqual([{ imei1: A, imei2: B }])
    await expect(
      sellHandsets(units, phone, {
        ...line,
        imeis: [{ imei1: A }],
        salesInvoiceId: 'inv-2',
      }),
    ).rejects.toThrow(`IMEI ${A} is not in stock`)
  })

  test('cannot sell the same handset twice on one bill', async () => {
    const units = await stocked()

    await expect(
      sellHandsets(units, phone, {
        quantity: '2',
        unit: 'Nos',
        imeis: [{ imei1: A }, { imei1: B }],
        salesInvoiceId: 'inv-1',
      }),
    ).rejects.toThrow('twice')
  })

  test('cancelling a sale puts its handsets back', async () => {
    const units = await stocked()
    await sellHandsets(units, phone, {
      ...line,
      imeis: [{ imei1: A }],
      salesInvoiceId: 'inv-1',
    })

    await releaseSoldHandsets(units, 'company-1', 'inv-1')

    const rows = await units.listByCompanyId('company-1')
    expect(rows.every((row) => row.status === 'in_stock')).toBe(true)
  })

  test('a customer can return only what that invoice sold', async () => {
    const units = await stocked()
    await sellHandsets(units, phone, {
      ...line,
      imeis: [{ imei1: A }],
      salesInvoiceId: 'inv-1',
    })

    await expect(
      returnHandsetsFromCustomer(units, phone, {
        ...line,
        imeis: [{ imei1: C }],
        salesInvoiceId: 'inv-1',
      }),
    ).rejects.toThrow('was not sold on this invoice')
    await returnHandsetsFromCustomer(units, phone, {
      ...line,
      imeis: [{ imei1: A }],
      salesInvoiceId: 'inv-1',
    })
    const rows = await units.listByCompanyId('company-1')
    expect(rows.find((row) => row.imei1 === A)?.status).toBe('in_stock')
  })

  test('a handset sent back to the supplier leaves stock for good', async () => {
    const units = await stocked()

    await returnHandsetsToSupplier(units, phone, {
      ...line,
      imeis: [{ imei1: C }],
      purchaseBillId: 'bill-1',
      billNamesHandsets: true,
    })

    await expect(
      sellHandsets(units, phone, {
        ...line,
        imeis: [{ imei1: C }],
        salesInvoiceId: 'inv-1',
      }),
    ).rejects.toThrow('is not in stock')
  })
})
