import Decimal from 'decimal.js'

import { isValidAmount } from '#/lib/amount-schema.ts'
import type { VoucherLineDraft } from '#/features/accounting/voucher-math.ts'

type CheckedLine = Pick<
  VoucherLineDraft,
  | 'key'
  | 'itemId'
  | 'quantity'
  | 'unitFactor'
  | 'rate'
  | 'discountPercent'
  | 'discountMode'
  | 'freeQuantity'
  | 'imeis'
>

export type VoucherLineProblems = {
  item?: string
  quantity?: string
  rate?: string
  discountPercent?: string
  freeQuantity?: string
  imei?: string
}

export type VoucherProblems = {
  party?: string
  supplierBillNumber?: string
  placeOfSupply?: string
  /** A freight, packing, discount or round off that is not a number. */
  charges?: true
  lines: Partial<Record<string, VoucherLineProblems>>
}

function decimal(value: string): Decimal | null {
  const text = value.trim()
  return /^-?(\d+\.?\d*|\.\d+)$/.test(text) ? new Decimal(text) : null
}

/** Everything wrong with a bill before saving, so all of it shows at once. */
export function checkVoucher(voucher: {
  isSales: boolean
  partyId: string
  supplierBillNumber: string
  charges: Record<string, string>
  placeOfSupplyProblem: string | undefined
  lines: Array<CheckedLine>
  tracksImei: (itemId: string) => boolean
}): VoucherProblems {
  const { isSales, lines } = voucher
  const problems: VoucherProblems = { lines: {} }
  if (!voucher.partyId) {
    problems.party = isSales ? 'Select a customer.' : 'Select a supplier.'
  }
  if (!isSales && !voucher.supplierBillNumber.trim()) {
    problems.supplierBillNumber = 'Enter the bill no. printed on the bill.'
  }
  if (voucher.placeOfSupplyProblem) {
    problems.placeOfSupply = voucher.placeOfSupplyProblem
  }
  if (!Object.values(voucher.charges).every(isValidAmount)) {
    problems.charges = true
  }

  const filled = lines.filter((line) => line.itemId)
  const first = lines.at(0)
  if (filled.length === 0 && first) {
    problems.lines[first.key] = { item: 'Select an item.' }
  }
  for (const line of filled) {
    const wrong: VoucherLineProblems = {}
    const quantity = decimal(line.quantity)
    const discount = decimal(line.discountPercent || '0')
    // A batch can give only the free goods of a line.
    const freeOnly =
      quantity?.isZero() && decimal(line.freeQuantity || '0')?.gt(0)
    if (!quantity?.gt(0) && !freeOnly) {
      wrong.quantity = 'Enter a quantity above 0.'
    }
    if (!decimal(line.rate)?.gt(0)) wrong.rate = 'Enter a rate above 0.'
    const inRupees = line.discountMode === 'amount'
    const most = inRupees
      ? (quantity ?? new Decimal(0)).mul(decimal(line.rate) ?? 0)
      : 100
    if (!discount || discount.lt(0) || discount.gt(most)) {
      wrong.discountPercent = inRupees
        ? 'Discount is more than the line is worth.'
        : 'Discount must be 0 to 100%.'
    }
    if (!decimal(line.freeQuantity || '0')?.gte(0)) {
      wrong.freeQuantity = 'Enter a free quantity of 0 or more.'
    } else if (
      Number(line.freeQuantity || 0) &&
      voucher.tracksImei(line.itemId)
    ) {
      wrong.freeQuantity =
        'Give a free handset its own line with a 100% discount.'
    }
    if (quantity?.gt(0) && voucher.tracksImei(line.itemId)) {
      const numbered = line.imeis?.length ?? 0
      if (isSales && !quantity.eq(numbered)) {
        wrong.imei = 'Choose the IMEI of every handset.'
      } else if (!isSales && quantity.lt(numbered)) {
        wrong.imei = 'There are more IMEI numbers than handsets.'
      }
    }
    if (Object.keys(wrong).length > 0) problems.lines[line.key] = wrong
  }
  return problems
}

export function hasVoucherProblems(problems: VoucherProblems) {
  const { lines, ...fields } = problems
  return Object.keys(fields).length > 0 || Object.keys(lines).length > 0
}

export type LineStock = { available: string; short: boolean }

/**
 * What is in stock for each line, and whether the bill sells more of the item
 * than that. Items missing from `available` do not keep stock.
 */
export function stockForLines(
  lines: Array<
    Pick<
      CheckedLine,
      'key' | 'itemId' | 'quantity' | 'freeQuantity' | 'unitFactor'
    >
  >,
  available: Map<string, string>,
): Partial<Record<string, LineStock>> {
  const wanted = new Map<string, Decimal>()
  for (const line of lines) {
    wanted.set(
      line.itemId,
      (wanted.get(line.itemId) ?? new Decimal(0)).plus(
        (decimal(line.quantity) ?? new Decimal(0))
          .plus(decimal(line.freeQuantity || '0') ?? 0)
          .mul(line.unitFactor || '1'),
      ),
    )
  }
  const stock: Partial<Record<string, LineStock>> = {}
  for (const line of lines) {
    const left = available.get(line.itemId)
    if (left === undefined) continue
    stock[line.key] = {
      available: left,
      short: wanted.get(line.itemId)?.gt(left) ?? false,
    }
  }
  return stock
}
