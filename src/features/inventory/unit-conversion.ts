import Decimal from 'decimal.js'

import { suppliedQuantity } from '#/features/documents/bill-line-extras.ts'

/**
 * An item with a second unit is billed in either one. `conversionFactor` is
 * the number of base units in one second unit; a bill line keeps that number
 * as its `unitFactor`, and stock always moves in the base unit.
 */
type UnitItem = {
  baseUnit: string
  alternateUnit?: string
  conversionFactor?: string
  tracksImei?: boolean
}

function factorOf(value: string | undefined): Decimal | null {
  const text = value?.trim() ?? ''
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(text)) return null
  const factor = new Decimal(text)
  return factor.gt(0) ? factor : null
}

/** Base units in one second unit; null when the item is billed in one unit. */
export function secondUnitFactor(item: UnitItem): string | null {
  // A handset is counted one at a time.
  if (item.tracksImei) return null
  if (!item.alternateUnit || item.alternateUnit === item.baseUnit) return null
  return factorOf(item.conversionFactor)?.toString() ?? null
}

/**
 * Base units in one of the unit billed. `saved` is what the line was billed at
 * before, so editing a bill does not re-count it after the item changes.
 */
export function unitFactorFor(
  item: UnitItem | null | undefined,
  unit: string,
  saved?: string,
): string {
  if (!item || unit === item.baseUnit) return '1'
  const kept = factorOf(saved)
  if (kept) return kept.toString()
  return unit === item.alternateUnit ? (secondUnitFactor(item) ?? '1') : '1'
}

export function inBaseUnit(quantity: string, unitFactor?: string): string {
  return new Decimal(quantity || '0').mul(unitFactor || '1').toString()
}

/** Everything that moves stock with a line, free goods included. */
export function baseQuantity(line: {
  quantity: string
  freeQuantity?: string
  unitFactor?: string
}): string {
  return inBaseUnit(suppliedQuantity(line), line.unitFactor)
}

/** The unit a line's stock movement is recorded in. */
export function stockUnit(
  item: { baseUnit: string } | null | undefined,
  line: { unit: string; unitFactor?: string },
): string {
  return item && (line.unitFactor || '1') !== '1' ? item.baseUnit : line.unit
}

/** A rate per one unit as the rate per another. */
export function convertRate(
  rate: string,
  fromFactor: string,
  toFactor: string,
): string {
  // Half-typed rates are left as they are.
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(rate.trim())) return rate
  const exact = new Decimal(rate)
    .mul(toFactor)
    .div(fromFactor)
    .toDecimalPlaces(4)
  // 100 a box is 8.3333 a piece; the way back must read 100, not 99.9996.
  // Only on the way to a bigger unit, and only by what rounding to four
  // places can have lost: a gram's price must keep its fractions.
  const paise = exact.toDecimalPlaces(2)
  const slack = Decimal.min(
    new Decimal('0.00005').mul(toFactor).div(fromFactor),
    '0.005',
  )
  const value =
    new Decimal(toFactor).gt(fromFactor) && exact.minus(paise).abs().lte(slack)
      ? paise
      : exact
  return value.decimalPlaces() > 2 ? value.toString() : value.toFixed(2)
}

type RatedLine = {
  key: string
  itemId: string
  rate: string
  unitFactor?: string
}

/** Lines whose unit was just changed carry their rate over to the new one. */
export function convertLineRates<TLine extends RatedLine>(
  before: ReadonlyArray<TLine>,
  after: ReadonlyArray<TLine>,
): Array<TLine> {
  const previous = new Map(before.map((line) => [line.key, line]))
  return after.map((line) => {
    const old = previous.get(line.key)
    const from = old?.unitFactor || '1'
    const to = line.unitFactor || '1'
    return old?.itemId === line.itemId && old.rate === line.rate && from !== to
      ? { ...line, rate: convertRate(line.rate, from, to) }
      : line
  })
}

/**
 * The conversion each line is counted with. The client's figure is only taken
 * where the bill being edited was already saved with it.
 */
export function trustedUnitFactors<
  TLine extends { itemId: string; unit: string; unitFactor?: string },
>(
  lines: Array<TLine>,
  itemOf: ReadonlyMap<string, UnitItem>,
  saved: ReadonlyArray<{ itemId: string; unit: string; unitFactor?: string }>,
): Array<TLine> {
  return lines.map((line) => {
    const kept = saved.some(
      (old) =>
        old.itemId === line.itemId &&
        old.unit === line.unit &&
        (old.unitFactor || '1') === (line.unitFactor || '1'),
    )
    return kept
      ? line
      : {
          ...line,
          unitFactor: unitFactorFor(itemOf.get(line.itemId), line.unit),
        }
  })
}
