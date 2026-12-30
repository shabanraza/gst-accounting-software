import { describe, expect, test } from 'vitest'

import { itemsToCsv, partiesToCsv } from '#/features/exports/masters-export.ts'
import { parseBusyExport } from '#/features/imports/busy-format-parser.ts'
import {
  commitImportItems,
  commitImportParties,
} from '#/features/imports/import-commit-service.ts'
import {
  dryRunImportItems,
  dryRunImportParties,
} from '#/features/imports/import-dry-run-service.ts'
import { InMemoryItemRepository } from '#/features/inventory/inventory-store.ts'
import { createItem } from '#/features/inventory/item-service.ts'
import { createParty } from '#/features/parties/party-service.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'

import type {
  ImportItemRow,
  ImportPartyRow,
} from '#/features/imports/import-dry-run-service.ts'

const companyId = 'company-1'
const accounts = { receivableAccountId: 'r', payableAccountId: 'p' }

/** The saved fields, without the ones that belong to one record. */
const plain = <T extends { id: string; createdAt: Date }>({
  id: _id,
  createdAt: _createdAt,
  ...rest
}: T) => rest

describe('an exported file can be imported again', () => {
  test('items keep every field', async () => {
    const from = new InMemoryItemRepository()
    const phone = await createItem(from, {
      companyId,
      name: 'Cover, "clear"',
      alias: 'CV-1',
      barcode: '8901234567890',
      itemGroup: 'Covers',
      hsnCode: '3926',
      gstRate: '18.00',
      baseUnit: 'Nos',
      purchaseRate: '40.00',
      saleRate: '99.00',
      saleRateInclusive: true,
      mrp: '149.00',
      wholesaleRate: '70.00',
      wholesaleMinQuantity: '10',
      saleDiscountPercent: '5',
      reorderLevel: '12',
      location: 'Rack 4',
      description: '-- soft\nand clear',
      tracksInventory: true,
    })
    const repair = await createItem(from, {
      companyId,
      name: 'Repair',
      hsnCode: '998713',
      gstRate: '18.00',
      baseUnit: 'Nos',
      purchaseRate: '0.00',
      saleRate: '200.00',
      tracksInventory: false,
    })
    const rows = parseBusyExport(
      itemsToCsv([phone, repair], () => '3'),
      'items',
    ) as unknown as Array<ImportItemRow>
    expect(dryRunImportItems(rows).errors).toEqual([])

    const to = new InMemoryItemRepository()
    const result = await commitImportItems(to, { companyId, rows })
    expect(result.createdCount).toBe(2)
    const [first, second] = await to.listByCompanyId(companyId)
    expect(plain(first)).toEqual({
      ...plain(phone),
      description: '-- soft and clear',
    })
    expect(second).toMatchObject({ saleRate: '200.00', tracksInventory: false })

    // Bringing the same file in again leaves the items alone.
    expect(await commitImportItems(to, { companyId, rows })).toMatchObject({
      createdCount: 0,
      skippedCount: 2,
    })
  })

  test('parties keep contact, group and credit details', async () => {
    const from = new InMemoryPartyRepository()
    const party = await createParty(from, {
      ...accounts,
      companyId,
      name: 'Asha Traders',
      partyType: 'both',
      partyGroup: 'Wholesale',
      gstin: '27AAPFU0939F1ZV',
      pan: 'AAPFU0939F',
      stateCode: '27',
      contactPhone: '+91 98765 43210',
      contactEmail: 'asha@example.com',
      whatsappNumber: '9876500000',
      addressLine1: '12, MG Road',
      city: 'Pune',
      pincode: '411001',
      creditLimit: '50000',
      paymentTermsDays: 15,
    })
    const rows = parseBusyExport(
      partiesToCsv([party], () => '-250.00'),
      'parties',
    ) as unknown as Array<ImportPartyRow>
    expect(dryRunImportParties(rows).errors).toEqual([])
    const to = new InMemoryPartyRepository()
    await commitImportParties(to, { companyId, rows, ...accounts })
    expect(plain((await to.listByCompanyId(companyId))[0])).toEqual(
      plain(party),
    )
  })
})

describe('import messages', () => {
  test('names a missing name column and lists what the file has', () => {
    expect(() => parseBusyExport('Foo,Bar\n1,2', 'items')).toThrow(
      'No name column was found. Call the first column "Item name". The file has: Foo, Bar.',
    )
  })

  test('points at the earlier row when a name repeats', () => {
    const row = { name: 'Yarn', hsn: '', rate: '10', unit: 'Kg' }
    expect(dryRunImportItems([row, { ...row, name: ' yarn ' }]).errors).toEqual(
      [{ rowNumber: 2, messages: ['Name is the same as in row 1'] }],
    )
  })
})
