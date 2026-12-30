import Decimal from 'decimal.js'

import { rateFromPrice } from '#/features/accounting/item-price-history.ts'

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
 * the wholesale rate from its minimum quantity up, else the sale rate less
 * the item's usual discount.
 */
export function resolveSalePrice(
  item: PricedItem,
  quantity: string,
  { taxMode, listRate }: SalePriceContext,
): SalePrice {
  if (listRate !== undefined) return { rate: listRate, discountPercent: '0' }
  const wholesale = isWholesaleQuantity(item, quantity)
  const rate = (wholesale ? item.wholesaleRate : item.saleRate) ?? '0.00'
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

/**
 * What changes on a sales line when its quantity does. A rate or discount
 * typed by hand is kept; only the item's own price follows the quantity.
 */
export function repriceForQuantity(
  item: PricedItem,
  line: SalePrice & { quantity: string },
  quantity: string,
  context: SalePriceContext,
): Partial<SalePrice> {
  const current = resolveSalePrice(item, line.quantity, context)
  if (
    line.rate !== current.rate ||
    line.discountPercent !== current.discountPercent
  ) {
    return {}
  }
  const next = resolveSalePrice(item, quantity, context)
  return next.rate === current.rate &&
    next.discountPercent === current.discountPercent
    ? {}
    : next
}
