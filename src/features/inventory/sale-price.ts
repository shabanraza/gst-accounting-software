import Decimal from 'decimal.js'

import { rateFromPrice } from '#/features/accounting/item-price-history.ts'
import {
  convertLineRates,
  convertRate,
  inBaseUnit,
} from '#/features/inventory/unit-conversion.ts'

import type { TaxMode } from '#/features/accounting/voucher-math.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

type PricedItem = Pick<
  ItemRecord,
  | 'saleRate'
  | 'saleRateInclusive'
  | 'wholesaleRate'
  | 'wholesaleMinQuantity'
  | 'saleDiscountPercent'
  | 'gstRate'
>

export type SalePriceContext = {
  /**
   * How rates are typed on the bill. A bill without GST takes `inclusive`, so
   * a price that includes tax is charged as it is.
   */
  taxMode: TaxMode
  /** The customer's price list rate, which wins over the item's own prices. */
  listRate?: string
  /** The customer buys at wholesale, whatever the quantity. */
  wholesale?: boolean
}

export type SalePrice = { rate: string; discountPercent: string }

function numberOf(value: string | undefined) {
  const text = value?.trim() ?? ''
  return /^(\d+(\.\d*)?|\.\d+)$/.test(text) ? new Decimal(text) : null
}

/** Whether this many pieces are sold at the wholesale rate. */
export function isWholesaleQuantity(item: PricedItem, quantity: string) {
  const minimum = numberOf(item.wholesaleMinQuantity)
  const amount = numberOf(quantity)
  return Boolean(
    minimum?.gt(0) &&
    numberOf(item.wholesaleRate)?.gt(0) &&
    amount?.gte(minimum),
  )
}

/**
 * The rate and discount an item is sold at: the customer's price list, else
 * the wholesale rate for a wholesale customer or from its minimum quantity up,
 * else the sale rate less the item's usual discount. `unitFactor` is the base
 * units in one of the unit billed.
 */
export function resolveSalePrice(
  item: PricedItem,
  quantity: string,
  { taxMode, listRate, wholesale: wholesaleCustomer }: SalePriceContext,
  unitFactor = '1',
): SalePrice {
  const perUnit = (rate: string) =>
    unitFactor === '1' ? rate : convertRate(rate, '1', unitFactor)
  if (listRate !== undefined) {
    return { rate: perUnit(listRate), discountPercent: '0' }
  }
  const pieces = numberOf(quantity) ? inBaseUnit(quantity, unitFactor) : ''
  const wholesale = wholesaleCustomer
    ? Boolean(numberOf(item.wholesaleRate)?.gt(0))
    : isWholesaleQuantity(item, pieces)
  const rate = perUnit(
    (wholesale ? item.wholesaleRate : item.saleRate) ?? '0.00',
  )
  return {
    rate: item.saleRateInclusive
      ? rateFromPrice(
          { rate, gstRate: item.gstRate, taxMode: 'inclusive' },
          taxMode,
          item.gstRate,
        )
      : rate,
    discountPercent: wholesale ? '0' : item.saleDiscountPercent || '0',
  }
}

type PricedLine = SalePrice & {
  key: string
  itemId: string
  quantity: string
  discountMode?: 'percent' | 'amount'
  unitFactor?: string
}

/**
 * Bill lines after a change to them or to how rates are typed: each line still
 * at its item's own price gets the price for its new quantity.
 */
export function repriceLines<TLine extends PricedLine>(
  before: ReadonlyArray<TLine>,
  after: ReadonlyArray<TLine>,
  itemOf: (itemId: string) => PricedItem | undefined,
  contextOf: (itemId: string) => SalePriceContext,
  nextContextOf = contextOf,
): Array<TLine> {
  const previous = new Map(before.map((line) => [line.key, line]))
  const converted = convertLineRates(before, after)
  return after.map((line, index) => {
    const old = previous.get(line.key)
    const item = itemOf(line.itemId)
    const kept = converted[index]
    if (!item || old?.itemId !== line.itemId) return kept
    // A discount in rupees was typed by hand.
    if (line.discountMode === 'amount') return kept
    const current = resolveSalePrice(
      item,
      old.quantity,
      contextOf(line.itemId),
      old.unitFactor || '1',
    )
    const next = resolveSalePrice(
      item,
      line.quantity,
      nextContextOf(line.itemId),
      line.unitFactor || '1',
    )
    const isOwnPrice =
      line.rate === current.rate &&
      line.discountPercent === current.discountPercent
    return isOwnPrice &&
      (next.rate !== current.rate ||
        next.discountPercent !== current.discountPercent)
      ? { ...line, ...next }
      : kept
  })
}

/** Lines after another customer is chosen for the bill. */
export function repriceForBuyer<TLine extends PricedLine>(
  lines: ReadonlyArray<TLine>,
  itemOf: (itemId: string) => PricedItem | undefined,
  contextOf: (itemId: string) => SalePriceContext,
  buyer: { wholesale: boolean; keepsPriceList: boolean },
): Array<TLine> {
  return repriceLines(lines, lines, itemOf, contextOf, (itemId) => {
    const current = contextOf(itemId)
    return {
      ...current,
      wholesale: buyer.wholesale,
      listRate: buyer.keepsPriceList ? current.listRate : undefined,
    }
  })
}
