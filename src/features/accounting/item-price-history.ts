import Decimal from 'decimal.js'
import { z } from 'zod'

import type { TaxMode } from '#/features/accounting/voucher-math.ts'

const PRICES_SHOWN = 5

export const itemPricesInputSchema = z.object({
  companyId: z.string().uuid(),
  itemId: z.string().uuid(),
  partyId: z.string().uuid().optional(),
})

export type ItemPriceQuery = {
  itemId: string
  partyId?: string
  exceptPartyId?: string
  limit: number
}

export type ItemPriceRecord = {
  /** The invoice or bill line the price is from. */
  id: string
  number: string
  date: string
  partyId: string
  partyName: string
  quantity: string
  unit: string
  rate: string
  gstRate: string
  discountPercent: string
  taxMode: TaxMode
}

export type PricedDocument = {
  id: string
  number: string
  date: string
  partyId: string
  partyName: string
  taxMode: TaxMode
  createdAt: Date
  lines: Array<{
    itemId: string
    quantity: string
    unit: string
    rate: string
    gstRate: string
    discountPercent: string
  }>
}

/** The newest prices of one item, as the database query returns them. */
export function collectItemPrices(
  documents: Array<PricedDocument>,
  query: ItemPriceQuery,
): Array<ItemPriceRecord> {
  return documents
    .filter(
      ({ partyId }) =>
        (!query.partyId || partyId === query.partyId) &&
        (!query.exceptPartyId || partyId !== query.exceptPartyId),
    )
    .sort(
      (a, b) =>
        b.date.localeCompare(a.date) ||
        b.createdAt.getTime() - a.createdAt.getTime(),
    )
    .flatMap((document) =>
      document.lines
        .filter((line) => line.itemId === query.itemId)
        .map((line, index) => ({
          id: `${document.id}-${index}`,
          number: document.number,
          date: document.date,
          partyId: document.partyId,
          partyName: document.partyName,
          quantity: line.quantity,
          unit: line.unit,
          rate: line.rate,
          gstRate: line.gstRate,
          discountPercent: line.discountPercent,
          taxMode: document.taxMode,
        })),
    )
    .slice(0, query.limit)
}

/** The last prices with the chosen party, and with everyone else. */
export async function loadItemPrices(
  list: (
    companyId: string,
    query: ItemPriceQuery,
  ) => Promise<Array<ItemPriceRecord>>,
  companyId: string,
  { itemId, partyId }: { itemId: string; partyId?: string },
) {
  const limit = PRICES_SHOWN
  const [party, others] = await Promise.all([
    partyId ? list(companyId, { itemId, partyId, limit }) : [],
    list(companyId, { itemId, exceptPartyId: partyId, limit }),
  ])
  return { party, others }
}

/** A past price as the rate of a bill that prices with or without GST. */
export function rateFromPrice(
  price: Pick<ItemPriceRecord, 'rate' | 'gstRate' | 'taxMode'>,
  taxMode: TaxMode,
  gstRate: string,
): string {
  if (price.taxMode === taxMode) return price.rate
  const factor = (rate: string) => new Decimal(rate || 0).div(100).plus(1)
  const rate = new Decimal(price.rate)
  return (
    taxMode === 'exclusive'
      ? rate.div(factor(price.gstRate))
      : rate.times(factor(gstRate))
  ).toFixed(2)
}
