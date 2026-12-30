import { stateLabel } from '#/features/app-shell/data/india-masters.ts'
import { toCsv } from '#/lib/csv.ts'

import type { ItemRecord } from '#/features/inventory/item-service.ts'
import type { PartyRecord } from '#/features/parties/party-service.ts'

// The headings are ones the import reads, so an exported file can be edited
// and brought in again (see busy-format-parser.ts).

type Column<T> = [heading: string, value: (row: T) => string]

function build<T>(columns: Array<Column<T>>, rows: Array<T>) {
  return toCsv([
    columns.map(([heading]) => heading),
    ...rows.map((row) => columns.map(([, value]) => value(row))),
  ])
}

/** Zero amounts are left blank, as they were typed. */
const amount = (value: string | null | undefined) =>
  Number(value ?? 0) > 0 ? (value ?? '') : ''

const partyTypeLabel = {
  customer: 'Customer',
  supplier: 'Supplier',
  both: 'Both',
}

export function partiesToCsv(
  parties: Array<PartyRecord>,
  balanceOf: (partyId: string) => string,
): string {
  return build<PartyRecord>(
    [
      ['Party name', (party) => party.name],
      ['Type', (party) => partyTypeLabel[party.partyType]],
      ['Party group', (party) => party.partyGroup ?? ''],
      ['GSTIN', (party) => party.gstin ?? ''],
      ['PAN', (party) => party.pan ?? ''],
      ['Phone', (party) => party.contactPhone ?? ''],
      ['WhatsApp number', (party) => party.whatsappNumber ?? ''],
      ['Email', (party) => party.contactEmail ?? ''],
      ['Address line 1', (party) => party.addressLine1 ?? ''],
      ['Address line 2', (party) => party.addressLine2 ?? ''],
      ['City', (party) => party.city ?? ''],
      ['PIN code', (party) => party.pincode ?? ''],
      ['State code', (party) => party.stateCode],
      ['State', (party) => stateLabel(party.stateCode)],
      ['Credit limit', (party) => amount(party.creditLimit)],
      ['Credit days', (party) => String(party.paymentTermsDays)],
      [
        "Balance (you'll get)",
        (party) => {
          const balance = balanceOf(party.id)
          return Number(balance) > 0 ? balance : ''
        },
      ],
      [
        "Balance (you'll give)",
        (party) => {
          const balance = balanceOf(party.id)
          return Number(balance) < 0 ? balance.slice(1) : ''
        },
      ],
    ],
    parties,
  )
}

export function itemsToCsv(
  items: Array<ItemRecord>,
  stockOf: (itemId: string) => string,
): string {
  return build<ItemRecord>(
    [
      ['Item name', (item) => item.name],
      ['Item type', (item) => (item.tracksInventory ? 'Product' : 'Service')],
      ['Item group', (item) => item.itemGroup],
      ['HSN/SAC', (item) => (item.hsnCode === '0000' ? '' : item.hsnCode)],
      ['GST rate', (item) => item.gstRate],
      ['Unit', (item) => item.baseUnit],
      ['Sale rate', (item) => item.saleRate],
      [
        'Sale rate includes GST',
        (item) => (item.saleRateInclusive ? 'Yes' : 'No'),
      ],
      ['Sale discount %', (item) => amount(item.saleDiscountPercent)],
      ['Purchase rate', (item) => item.purchaseRate],
      ['MRP', (item) => amount(item.mrp)],
      ['Wholesale rate', (item) => amount(item.wholesaleRate)],
      ['Wholesale min qty', (item) => amount(item.wholesaleMinQuantity)],
      ['Low stock level', (item) => amount(item.reorderLevel)],
      ['Item code', (item) => item.alias],
      ['Barcode', (item) => item.barcode ?? ''],
      ['Location', (item) => item.location ?? ''],
      ['Description', (item) => item.description ?? ''],
      ['Active', (item) => (item.isActive === false ? 'No' : 'Yes')],
      [
        'Stock on hand',
        (item) => (item.tracksInventory ? stockOf(item.id) : ''),
      ],
    ],
    items,
  )
}
