import Decimal from 'decimal.js'

import {
  calculateGst,
  calculateInclusiveGst,
} from '#/features/gst/gst-calculator.ts'

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

export type SupplyRegion = 'local' | 'central'
export type TaxMode = 'exclusive' | 'inclusive'

export type VoucherLineDraft = {
  key: string
  itemId: string
  itemName: string
  hsnCode: string
  gstRate: string
  unit: string
  /** Base units in one `unit`; blank is the base unit. */
  unitFactor?: string
  uqc: string
  quantity: string
  rate: string
  /** The discount as typed: a percent, or rupees when `discountMode` says so. */
  discountPercent: string
  discountMode?: BillDiscountMode
  /** Printed under the item. */
  note?: string
  /** Goods given without charge, on top of the quantity. */
  freeQuantity?: string
  godownName: string
  /** Handsets on the line, for an IMEI-tracked item. */
  imeis?: Array<{ imei1: string; imei2?: string }>
  /** For an item kept by batch; blank on a sale means soonest expiry. */
  batchNo?: string
  expiryDate?: string
}

export type ComputedVoucherLine = VoucherLineDraft & {
  grossAmount: string
  discountAmount: string
  taxableAmount: string
  cgstAmount: string
  sgstAmount: string
  igstAmount: string
  lineTotal: string
}

export type VoucherSundry = {
  freight: string
  packing: string
  roundOff: string
  billDiscount?: string
}

export type VoucherTotals = {
  taxableAmount: string
  cgstAmount: string
  sgstAmount: string
  igstAmount: string
  totalGstAmount: string
  sundryTotal: string
  billDiscountAmount: string
  grandTotal: string
}

function money(value: string) {
  const parsed = Number(value)
  return new Decimal(Number.isFinite(parsed) ? parsed : 0)
}

function format(value: Decimal) {
  return value.toFixed(2)
}

export function isValidStateCode(code: string | null | undefined): boolean {
  return /^[0-9]{2}$/.test((code ?? '').trim())
}

export function resolveStateCode(
  ...candidates: Array<string | null | undefined>
): string {
  for (const candidate of candidates) {
    const normalized = (candidate ?? '').trim()
    if (isValidStateCode(normalized)) {
      return normalized
    }
  }
  return ''
}

export function resolvePlaceOfSupply(input: {
  region: SupplyRegion
  selectedPlaceOfSupply: string
  partyStateCode: string
  companyStateCode: string
}): string {
  const companyState = resolveStateCode(input.companyStateCode)
  const partyState = resolveStateCode(input.partyStateCode, companyState)
  const selected = resolveStateCode(input.selectedPlaceOfSupply)

  if (input.region === 'local') {
    return companyState
  }

  return selected || partyState || companyState
}

/** Supply type and place of supply that go together when a party is picked. */
export function partySupplyDefaults(
  partyStateCode: string,
  companyStateCode: string,
): { region: SupplyRegion; placeOfSupply: string } {
  const companyState = resolveStateCode(companyStateCode)
  const region: SupplyRegion =
    resolveStateCode(partyStateCode, companyState) === companyState
      ? 'local'
      : 'central'
  return {
    region,
    placeOfSupply: resolvePlaceOfSupply({
      region,
      selectedPlaceOfSupply: '',
      partyStateCode,
      companyStateCode,
    }),
  }
}

export function partyStateForRegion(
  region: SupplyRegion,
  partyStateCode: string,
  companyStateCode: string,
) {
  if (region === 'local') {
    return companyStateCode
  }

  return partyStateCode === companyStateCode ? '' : partyStateCode
}

/**
 * The discount of a line as a percent, which is what is stored. A rupee
 * discount keeps enough decimals to give the same rupees back.
 */
export function lineDiscountPercent(
  line: Pick<
    VoucherLineDraft,
    'quantity' | 'rate' | 'discountPercent' | 'discountMode'
  >,
): string {
  if (line.discountMode !== 'amount') return line.discountPercent
  const gross = money(line.quantity).mul(money(line.rate))
  if (!gross.gt(0)) return '0'
  return money(line.discountPercent)
    .div(gross)
    .mul(100)
    .toDecimalPlaces(12)
    .toString()
}

/** How a saved line's discount is shown for editing. */
export function savedLineDiscount(line: {
  quantity: string
  rate: string
  discountPercent: string
  discountAmount: string
}): Pick<VoucherLineDraft, 'discountPercent' | 'discountMode'> {
  const percent = exactDiscountPercent(line)
  return percent === new Decimal(line.discountPercent).toString()
    ? { discountPercent: percent, discountMode: 'percent' }
    : { discountPercent: line.discountAmount, discountMode: 'amount' }
}

/** Credit days offered for a bill, with the party's own when it differs. */
export function creditDayChoices(partyDays = 0): Array<number> {
  return [...new Set([0, 7, 15, 30, 45, 60, 90, partyDays])].sort(
    (left, right) => left - right,
  )
}

/** The credit days between two dates, or null when the due date is earlier. */
export function creditDaysBetween(
  billDate: string,
  dueDate: string,
): number | null {
  const days =
    (Date.parse(`${dueDate}T00:00:00Z`) - Date.parse(`${billDate}T00:00:00Z`)) /
    86_400_000
  return days >= 0 ? days : null
}

/**
 * Splits a discount given before GST over the lines by their taxable value.
 * The shares add up to the discount exactly, and never to more than the lines
 * are worth.
 */
export function spreadBillDiscount(
  taxableAmounts: Array<string>,
  discount: string,
): Array<string> {
  const values = taxableAmounts.map(money)
  const total = values.reduce((sum, value) => sum.plus(value), new Decimal(0))
  const wanted = Decimal.min(money(discount), total)
  if (!total.gt(0) || !wanted.gt(0)) return values.map(() => '0.00')

  // Each share is the step in a rounded running total, so none is negative or
  // more than its line, however many lines there are.
  let value = new Decimal(0)
  let shared = new Decimal(0)
  return values.map((lineValue) => {
    value = value.plus(lineValue)
    const upToHere = wanted.mul(value).div(total).toDecimalPlaces(2)
    const share = upToHere.minus(shared)
    shared = upToHere
    return format(share)
  })
}

export function computeVoucherLine(
  line: VoucherLineDraft,
  region: SupplyRegion,
  partyStateCode: string,
  taxMode: TaxMode = 'exclusive',
  companyStateCode = '27',
  /** This line's share of a bill discount given before GST. */
  billDiscountShare = '0',
): ComputedVoucherLine {
  const qty = money(line.quantity)
  const rate = money(line.rate)
  const discountPercent = money(lineDiscountPercent(line))
  const gstRate = money(line.gstRate || '0')
  const grossAmount = qty.mul(rate)
  const discountAmount = grossAmount.mul(discountPercent).div(100)
  const netAmount = Decimal.max(
    grossAmount.minus(discountAmount),
    new Decimal(0),
  )

  const supply = {
    gstRate: line.gstRate || '0',
    companyStateCode,
    partyStateCode: partyStateForRegion(
      region,
      partyStateCode,
      companyStateCode,
    ),
  }
  // Same rule as the server: an inclusive price keeps taxable + GST equal to
  // the price entered.
  const full =
    taxMode === 'inclusive' && gstRate.gt(0)
      ? calculateInclusiveGst({ inclusiveAmount: format(netAmount), ...supply })
      : calculateGst({ taxableAmount: format(netAmount), ...supply })
  const discounted = money(billDiscountShare).gt(0)
  const gst = discounted
    ? calculateGst({
        taxableAmount: format(
          money(full.taxableAmount).minus(money(billDiscountShare)),
        ),
        ...supply,
      })
    : full

  return {
    ...line,
    grossAmount: format(grossAmount),
    discountAmount: format(discountAmount),
    taxableAmount: gst.taxableAmount,
    cgstAmount: gst.cgstAmount,
    sgstAmount: gst.sgstAmount,
    igstAmount: gst.igstAmount,
    lineTotal:
      taxMode === 'inclusive' && !discounted
        ? format(netAmount)
        : gst.totalAmount,
  }
}

export function computeVoucherTotals(
  lines: Array<ComputedVoucherLine>,
  sundry: VoucherSundry,
  options: { reverseCharge?: boolean } = {},
): VoucherTotals {
  const taxableAmount = lines.reduce(
    (sum, line) => sum.plus(money(line.taxableAmount)),
    new Decimal(0),
  )
  const cgstAmount = lines.reduce(
    (sum, line) => sum.plus(money(line.cgstAmount)),
    new Decimal(0),
  )
  const sgstAmount = lines.reduce(
    (sum, line) => sum.plus(money(line.sgstAmount)),
    new Decimal(0),
  )
  const igstAmount = lines.reduce(
    (sum, line) => sum.plus(money(line.igstAmount)),
    new Decimal(0),
  )
  const totalGstAmount = cgstAmount.plus(sgstAmount).plus(igstAmount)
  const billDiscountAmount = money(sundry.billDiscount ?? '0')
  const sundryTotal = money(sundry.freight)
    .plus(money(sundry.packing))
    .plus(money(sundry.roundOff))
    .minus(billDiscountAmount)
  // Under reverse charge the supplier's bill carries no GST; we pay it ourselves.
  const grandTotal = taxableAmount
    .plus(options.reverseCharge ? 0 : totalGstAmount)
    .plus(sundryTotal)

  return {
    taxableAmount: format(taxableAmount),
    cgstAmount: format(cgstAmount),
    sgstAmount: format(sgstAmount),
    igstAmount: format(igstAmount),
    totalGstAmount: format(totalGstAmount),
    sundryTotal: format(sundryTotal),
    billDiscountAmount: format(billDiscountAmount),
    grandTotal: format(grandTotal),
  }
}

/** The quantity on a bill, e.g. "5 Nos"; different units are never added up. */
export function formatTotalQuantity(
  lines: Array<Pick<VoucherLineDraft, 'itemId' | 'unit' | 'quantity'>>,
): string {
  const byUnit = new Map<string, Decimal>()
  for (const line of lines) {
    if (!line.itemId) continue
    const sum = byUnit.get(line.unit) ?? new Decimal(0)
    byUnit.set(line.unit, sum.plus(money(line.quantity)))
  }
  return (
    [...byUnit].map(([unit, sum]) => `${sum} ${unit}`.trim()).join(' · ') || '0'
  )
}

export type BillDiscountMode = 'amount' | 'percent'

/**
 * The rupee bill discount for what was typed. A percentage is taken on the
 * bill before freight, packing and round off, and is held between 0 and 100.
 */
export function resolveBillDiscount(
  mode: BillDiscountMode,
  input: string,
  base: string,
): string {
  if (mode === 'amount') return input
  const trimmed = input.trim()
  if (!/^\d*\.?\d+$|^\d+\.$/.test(trimmed)) return '0.00'
  const percent = Decimal.min(new Decimal(trimmed), 100)
  return format(money(base).times(percent).div(100))
}

/** The bill date plus the party's credit days, as YYYY-MM-DD. */
export function dueDateFromTerms(billDate: string, creditDays: number): string {
  const due = new Date(`${billDate}T00:00:00Z`)
  if (Number.isNaN(due.getTime())) return billDate
  due.setUTCDate(due.getUTCDate() + creditDays)
  return due.toISOString().slice(0, 10)
}

export type RoundOffMode = 'manual' | 'down' | 'up' | 'nearest'

/** The round off that brings `total` to a whole rupee, or the amount typed. */
export function resolveRoundOff(
  mode: RoundOffMode,
  input: string,
  total: string,
): string {
  if (mode === 'manual') return input
  const amount = money(total)
  const whole =
    mode === 'nearest'
      ? amount.toDecimalPlaces(0, Decimal.ROUND_HALF_UP)
      : mode === 'down'
        ? amount.floor()
        : amount.ceil()
  return format(whole.minus(amount))
}

export function emptyVoucherLine(defaultGodown = ''): VoucherLineDraft {
  return {
    key: crypto.randomUUID(),
    itemId: '',
    itemName: '',
    hsnCode: '',
    gstRate: '0.00',
    unit: '',
    uqc: '',
    quantity: '1',
    rate: '0.00',
    discountPercent: '0',
    godownName: defaultGodown,
  }
}

/**
 * Puts a scanned item on the bill: one more of it when a line for the same
 * item, unit and godown is already there, otherwise a new line of 1.
 */
export function addScannedItem(
  lines: Array<VoucherLineDraft>,
  scanned: Omit<VoucherLineDraft, 'key' | 'quantity' | 'discountPercent'>,
): Array<VoucherLineDraft> {
  const existing = lines.find(
    (line) =>
      line.itemId === scanned.itemId &&
      line.unit === scanned.unit &&
      line.godownName === scanned.godownName,
  )
  if (existing) {
    return lines.map((line) =>
      line === existing
        ? {
            ...line,
            quantity: new Decimal(line.quantity || '0').plus(1).toString(),
          }
        : line,
    )
  }

  const emptyIndex = lines.findIndex((line) => !line.itemId)
  if (emptyIndex === -1) {
    return [
      ...lines,
      { ...emptyVoucherLine(scanned.godownName), ...scanned, quantity: '1' },
    ]
  }
  return lines.map((line, index) =>
    index === emptyIndex ? { ...line, ...scanned, quantity: '1' } : line,
  )
}

/** The latest phone on the bill still short of IMEI numbers. */
export function lineAwaitingImei(
  lines: Array<VoucherLineDraft>,
  tracksImei: (itemId: string) => boolean,
): VoucherLineDraft | undefined {
  return lines
    .filter(
      (line) =>
        line.itemId &&
        tracksImei(line.itemId) &&
        (line.imeis?.length ?? 0) < Number(line.quantity || 0),
    )
    .at(-1)
}

export function createEmptyVoucherLines(
  count = 1,
  defaultGodown = '',
): Array<VoucherLineDraft> {
  return Array.from({ length: count }, () => emptyVoucherLine(defaultGodown))
}

/**
 * The discount percent that gives back a saved line's discount. The stored
 * percent has two decimals, too few when a bill discount was spread over it.
 */
export function exactDiscountPercent(line: {
  quantity: string
  rate: string
  discountPercent: string
  discountAmount: string
}): string {
  const gross = new Decimal(line.quantity).mul(line.rate)
  const stored = new Decimal(line.discountPercent)
  if (
    gross.isZero() ||
    gross.mul(stored).div(100).toFixed(2) ===
      new Decimal(line.discountAmount).toFixed(2)
  ) {
    return stored.toString()
  }
  return new Decimal(line.discountAmount)
    .div(gross)
    .mul(100)
    .toDecimalPlaces(8)
    .toString()
}
