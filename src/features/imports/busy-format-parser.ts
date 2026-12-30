import { InvalidCsvError, parseDelimitedRows } from '#/features/imports/csv-parser.ts'
import { resolveImportStateCode } from '#/features/imports/import-state-code.ts'

export type BusyImportKind = 'parties' | 'items'

// Headers seen in BUSY/EZY exports, Tally's Excel templates and plain CSV.
const PARTY_NAME_KEYS = [
  'account name',
  'party name',
  'customer name',
  'supplier name',
  'ledger name',
  'name',
  'account',
]
const PARTY_TYPE_KEYS = [
  'account type',
  'party type',
  'partytype',
  'type',
  'group',
  'account group',
]
const GSTIN_KEYS = ['gst no.', 'gst no', 'gstin', 'gst number', 'gst no ']
const STATE_KEYS = ['state', 'state code', 'statecode', 'state name']
const ITEM_NAME_KEYS = [
  'item name',
  'stock item',
  'stock item name',
  'name',
  'product name',
]
const HSN_KEYS = ['hsn/sac', 'hsn', 'hsn code', 'sac', 'hsn/sac code']
const RATE_KEYS = ['sale rate', 'sale price', 'selling price', 'rate', 'purchase rate', 'mrp']
const UNIT_KEYS = ['unit', 'main unit', 'base unit', 'uom']
const GST_RATE_KEYS = ['gst rate', 'gstrate', 'gst %', 'igst', 'igst rate', 'tax rate']

// Optional columns: field name, then the headers it goes by.
const PARTY_EXTRA_KEYS = {
  pan: ['pan', 'pan no', 'pan no.', 'pan number'],
  contactPhone: [
    'phone',
    'phone no',
    'phone no.',
    'phone number',
    'mobile',
    'mobile no',
    'mobile no.',
    'mobile number',
    'contact',
    'contact no',
  ],
  whatsappNumber: ['whatsapp number', 'whatsapp', 'whatsapp no'],
  contactEmail: ['email', 'e-mail', 'email id', 'email address'],
  addressLine1: ['address', 'address line 1', 'address 1', 'billing address'],
  addressLine2: ['address line 2', 'address 2'],
  city: ['city', 'town', 'station'],
  pincode: ['pin code', 'pincode', 'pin', 'zip'],
  partyGroup: ['party group', 'customer group'],
  creditLimit: ['credit limit'],
  paymentTermsDays: ['credit days', 'payment terms', 'credit period'],
} as const

const ITEM_EXTRA_KEYS = {
  purchaseRate: ['purchase rate', 'purchase price', 'cost price', 'cost'],
  mrp: ['mrp'],
  wholesaleRate: ['wholesale rate', 'wholesale price'],
  wholesaleMinQuantity: [
    'wholesale min qty',
    'wholesale minimum quantity',
    'minimum wholesale quantity',
  ],
  saleDiscountPercent: ['sale discount %', 'discount %', 'sale discount'],
  saleRateInclusive: ['sale rate includes gst', 'inclusive of tax'],
  itemGroup: ['item group', 'category', 'stock group', 'group'],
  alias: ['item code', 'alias', 'sku', 'code'],
  barcode: ['barcode', 'ean', 'ean code'],
  reorderLevel: ['low stock level', 'reorder level', 'minimum stock quantity'],
  location: ['location', 'item location', 'rack'],
  description: ['description'],
  itemType: ['item type', 'type'],
} as const

function pickExtras<T extends Record<string, ReadonlyArray<string>>>(
  row: Record<string, string>,
  keys: T,
): Partial<Record<keyof T, string>> {
  const found: Partial<Record<keyof T, string>> = {}
  for (const field of Object.keys(keys) as Array<keyof T>) {
    // An export writes '+91… so spreadsheets show it as text.
    const value = pickField(row, [...keys[field]]).replace(/^'(?=[=+\-@])/, '')
    if (value) found[field] = value
  }
  return found
}

function normalizeHeader(header: string): string {
  return header.trim().toLowerCase().replace(/\s+/g, ' ')
}

function pickField(
  row: Record<string, string>,
  aliases: Array<string>,
): string {
  const normalized = new Map(
    Object.entries(row).map(([key, value]) => [normalizeHeader(key), value]),
  )

  for (const alias of aliases) {
    const value = normalized.get(alias)
    if (value !== undefined && value.trim().length > 0) {
      return value.trim()
    }
  }

  return ''
}

function mapPartyType(rawType: string): 'customer' | 'supplier' | 'both' {
  const value = rawType.toLowerCase()
  if (value === 'both') {
    return 'both'
  }
  if (
    value.includes('supplier') ||
    value.includes('creditor') ||
    value.includes('purchase')
  ) {
    return 'supplier'
  }
  if (
    value.includes('customer') ||
    value.includes('debtor') ||
    value.includes('sales')
  ) {
    return 'customer'
  }
  return 'customer'
}

export function mapBusyPartyRow(
  row: Record<string, string>,
  defaultStateCode = '27',
) {
  const name = pickField(row, PARTY_NAME_KEYS)
  const gstin = pickField(row, GSTIN_KEYS) || null
  const stateCode = resolveImportStateCode(
    pickField(row, STATE_KEYS),
    gstin ?? '',
    defaultStateCode,
  )

  // Tally's templates have no type column; a "Supplier Name" header says it.
  const rawType =
    pickField(row, PARTY_TYPE_KEYS) ||
    (pickField(row, ['supplier name']) ? 'supplier' : '')

  return {
    name,
    partyType: mapPartyType(rawType),
    gstin,
    stateCode,
    ...pickExtras(row, PARTY_EXTRA_KEYS),
  }
}

export function mapBusyItemRow(row: Record<string, string>) {
  const name = pickField(row, ITEM_NAME_KEYS)
  // A missing HSN stays blank; the import stores a placeholder to fill in later.
  const hsn = pickField(row, HSN_KEYS)
  const rate = pickField(row, RATE_KEYS) || '0.00'
  const unit = pickField(row, UNIT_KEYS) || 'Nos'
  const gstRate = pickField(row, GST_RATE_KEYS)

  return {
    name,
    hsn,
    rate,
    unit,
    ...(gstRate ? { gstRate } : {}),
    ...pickExtras(row, ITEM_EXTRA_KEYS),
  }
}

export function parseBusyExport(
  text: string,
  kind: BusyImportKind,
  defaultStateCode = '27',
): Array<Record<string, string | null>> {
  const rows = parseDelimitedRows(text)
  const headers = Object.keys(rows.at(0) ?? {})
  const nameKeys = kind === 'parties' ? PARTY_NAME_KEYS : ITEM_NAME_KEYS
  if (rows.length === 0) {
    throw new InvalidCsvError(
      'The file has only a heading row. Add at least one row under it.',
    )
  }
  if (!headers.some((header) => nameKeys.includes(normalizeHeader(header)))) {
    throw new InvalidCsvError(
      `No name column was found. Call the first column "${kind === 'parties' ? 'Party name' : 'Item name'}". The file has: ${headers.slice(0, 6).join(', ')}.`,
    )
  }

  return rows
    .map((row) =>
      kind === 'parties'
        ? mapBusyPartyRow(row, defaultStateCode)
        : mapBusyItemRow(row),
    )
    .filter((row) => row.name.trim().length > 0)
}
