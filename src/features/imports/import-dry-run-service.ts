import { normalizeBarcode } from '#/features/inventory/barcode.ts'

export type ImportPartyRow = {
  name: string
  partyType: 'customer' | 'supplier' | 'both' | string
  gstin: string | null
  stateCode: string
  pan?: string
  contactPhone?: string
  contactEmail?: string
  whatsappNumber?: string
  addressLine1?: string
  addressLine2?: string
  city?: string
  pincode?: string
  partyGroup?: string
  creditLimit?: string
  paymentTermsDays?: string
}

export type ImportStockRow = {
  itemName: string
  quantity: string
  unit: string
  rate: string
  /** Used only when the item does not exist yet. */
  hsn?: string
  gstRate?: string
}

export type ImportItemRow = {
  name: string
  hsn: string
  rate: string
  unit: string
  /** Percentage; 0 when omitted. */
  gstRate?: string
  /** The sale rate when omitted. */
  purchaseRate?: string
  mrp?: string
  wholesaleRate?: string
  wholesaleMinQuantity?: string
  saleDiscountPercent?: string
  /** "Yes" when the sale rate includes GST. */
  saleRateInclusive?: string
  itemGroup?: string
  alias?: string
  barcode?: string
  reorderLevel?: string
  location?: string
  description?: string
  /** "Service" keeps no stock. */
  itemType?: string
}

export type ImportOpeningBalanceRow = {
  ledgerCode: string
  openingDebit: string
  openingCredit: string
}

export type ImportRowError = {
  rowNumber: number
  messages: Array<string>
}

export type ImportDryRunResult = {
  validCount: number
  errors: Array<ImportRowError>
  wroteData: false
}

function isGstRate(value: string): boolean {
  return /^\d{1,2}(\.\d{1,2})?$/.test(value.trim()) && Number(value) <= 40
}

/** An omitted rate means 0%; a blank one means the file had none to give. */
function gstRateMessage(rate: string | undefined): string | null {
  if (rate === undefined) return null
  if (!rate.trim()) return 'GST rate is missing'
  return isGstRate(rate) ? null : 'GST rate must be a percentage between 0 and 40'
}

const MONEY = /^\d+(\.\d{1,2})?$/
const QUANTITY = /^\d+(\.\d{1,3})?$/

/** The same name twice, whatever its case and spacing. */
export function importNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase()
}

/** Reports a value that an earlier row of the file already used. */
function repeatFinder(label: string) {
  const firstRow = new Map<string, number>()
  return (value: string | undefined, index: number): string | null => {
    const key = importNameKey(value ?? '')
    if (!key) return null
    const seen = firstRow.get(key)
    if (seen === undefined) {
      firstRow.set(key, index + 1)
      return null
    }
    return `${label} is the same as in row ${seen}`
  }
}

function optionalNumber(
  value: string | undefined,
  pattern: RegExp,
  message: string,
): string | null {
  const text = value?.trim() ?? ''
  return text && !pattern.test(text) ? message : null
}

export function isServiceRow(row: Pick<ImportItemRow, 'itemType'>): boolean {
  return /^serv/i.test(row.itemType?.trim() ?? '')
}

export function dryRunImportParties(
  rows: Array<ImportPartyRow>,
): ImportDryRunResult {
  const errors: Array<ImportRowError> = []
  let validCount = 0
  const repeatedName = repeatFinder('Name')

  rows.forEach((row, index) => {
    const messages: Array<string> = []

    if (!row.name.trim()) {
      messages.push('Party name is required')
    }

    for (const problem of [
      repeatedName(row.name, index),
      optionalNumber(
        row.creditLimit,
        MONEY,
        'Credit limit must be an amount, like 50000',
      ),
      optionalNumber(
        row.paymentTermsDays,
        /^\d{1,3}$/,
        'Credit days must be a whole number, like 30',
      ),
    ]) {
      if (problem) messages.push(problem)
    }

    if (!['customer', 'supplier', 'both'].includes(row.partyType)) {
      messages.push('Party type must be customer, supplier, or both')
    }

    if (!/^\d{2}$/.test(row.stateCode)) {
      messages.push('State code must be 2 digits')
    }

    if (row.gstin && !/^[0-9A-Z]{15}$/i.test(row.gstin)) {
      messages.push('GSTIN must be 15 characters')
    }

    if (messages.length > 0) {
      errors.push({ rowNumber: index + 1, messages })
    } else {
      validCount += 1
    }
  })

  return { validCount, errors, wroteData: false }
}

export function dryRunImportOpeningStock(
  rows: Array<ImportStockRow>,
): ImportDryRunResult {
  const errors: Array<ImportRowError> = []
  let validCount = 0

  rows.forEach((row, index) => {
    const messages: Array<string> = []

    if (!row.itemName.trim()) {
      messages.push('Item name is required')
    }

    if (!/^\d+(\.\d{1,3})?$/.test(row.quantity) || Number(row.quantity) <= 0) {
      messages.push('Quantity must be a positive number')
    }

    const gstRateError = gstRateMessage(row.gstRate)
    if (gstRateError) {
      messages.push(gstRateError)
    }

    if (!row.unit.trim()) {
      messages.push('Unit is required')
    }

    if (messages.length > 0) {
      errors.push({ rowNumber: index + 1, messages })
    } else {
      validCount += 1
    }
  })

  return { validCount, errors, wroteData: false }
}

export function dryRunImportItems(
  rows: Array<ImportItemRow>,
): ImportDryRunResult {
  const errors: Array<ImportRowError> = []
  let validCount = 0
  const repeatedName = repeatFinder('Name')
  const repeatedBarcode = repeatFinder('Barcode')

  rows.forEach((row, index) => {
    const messages: Array<string> = []

    if (!row.name.trim()) {
      messages.push('Item name is required')
    }

    const wholesale = Number(row.wholesaleRate?.trim() || 0) > 0
    for (const problem of [
      repeatedName(row.name, index),
      repeatedBarcode(row.barcode, index),
      normalizeBarcode(row.barcode) === null
        ? 'Barcode must be 12 or 13 digits with a correct last digit'
        : null,
      optionalNumber(
        row.purchaseRate,
        MONEY,
        'Purchase rate must be an amount, like 250.50',
      ),
      optionalNumber(row.mrp, MONEY, 'MRP must be an amount, like 250.50'),
      optionalNumber(
        row.wholesaleRate,
        MONEY,
        'Wholesale rate must be an amount, like 250.50',
      ),
      optionalNumber(
        row.wholesaleMinQuantity,
        QUANTITY,
        'Wholesale minimum quantity must be a number, like 10',
      ),
      wholesale && !(Number(row.wholesaleMinQuantity) > 0)
        ? 'Give the minimum quantity for the wholesale rate'
        : null,
      optionalNumber(
        row.saleDiscountPercent,
        /^(100(\.0+)?|\d{1,2}(\.\d{1,2})?)$/,
        'Sale discount must be a percentage from 0 to 100',
      ),
      optionalNumber(
        row.reorderLevel,
        QUANTITY,
        'Low stock level must be a number, like 5',
      ),
    ]) {
      if (problem) messages.push(problem)
    }

    // A blank HSN is allowed so switchers can import first and fill it in later.
    if (row.hsn.trim() && !/^(\d{4}|\d{6}|\d{8})$/.test(row.hsn)) {
      messages.push('HSN must be 4, 6 or 8 digits')
    }

    const gstRateError = gstRateMessage(row.gstRate)
    if (gstRateError) {
      messages.push(gstRateError)
    }

    if (!/^\d+(\.\d{1,2})?$/.test(row.rate)) {
      messages.push('Rate must be a valid money amount')
    }

    if (!row.unit.trim()) {
      messages.push('Unit is required')
    }

    if (messages.length > 0) {
      errors.push({ rowNumber: index + 1, messages })
    } else {
      validCount += 1
    }
  })

  return { validCount, errors, wroteData: false }
}

export function dryRunImportOpeningBalances(
  rows: Array<ImportOpeningBalanceRow>,
): ImportDryRunResult {
  const errors: Array<ImportRowError> = []
  let validCount = 0
  let totalDebit = 0
  let totalCredit = 0

  rows.forEach((row, index) => {
    const messages: Array<string> = []

    if (!row.ledgerCode.trim()) {
      messages.push('Ledger code is required')
    }

    const debit = row.openingDebit.trim() || '0'
    const credit = row.openingCredit.trim() || '0'
    const debitValid = /^\d+(\.\d{1,2})?$/.test(debit)
    const creditValid = /^\d+(\.\d{1,2})?$/.test(credit)

    if (!debitValid || !creditValid) {
      messages.push('Opening debit/credit must be valid money amounts')
    }

    if (debitValid && creditValid && Number(debit) > 0 && Number(credit) > 0) {
      messages.push('Provide either opening debit or opening credit, not both')
    }

    if (
      debitValid &&
      creditValid &&
      Number(debit) === 0 &&
      Number(credit) === 0
    ) {
      messages.push('Opening debit or credit must be greater than zero')
    }

    if (messages.length > 0) {
      errors.push({ rowNumber: index + 1, messages })
    } else {
      validCount += 1
      totalDebit += Number(debit)
      totalCredit += Number(credit)
    }
  })

  if (errors.length === 0 && totalDebit.toFixed(2) !== totalCredit.toFixed(2)) {
    errors.push({
      rowNumber: 0,
      messages: ['Opening debits and credits must balance'],
    })
    validCount = 0
  }

  return { validCount, errors, wroteData: false }
}
