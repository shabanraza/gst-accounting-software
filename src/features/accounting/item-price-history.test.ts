import { describe, expect, test } from 'vitest'

import {
  collectItemPrices,
  loadItemPrices,
  rateFromPrice,
} from '#/features/accounting/item-price-history.ts'
import type { PricedDocument } from '#/features/accounting/item-price-history.ts'

function doc(
  number: string,
  date: string,
  partyId: string,
  rate: string,
  itemId = 'phone',
): PricedDocument {
  return {
    id: number,
    number,
    date,
    partyId,
    partyName: partyId.toUpperCase(),
    taxMode: 'exclusive',
    createdAt: new Date(`${date}T10:00:00Z`),
    lines: [
      {
        itemId,
        rate,
        quantity: '1',
        unit: 'Nos',
        gstRate: '18.00',
        discountPercent: '0.00',
      },
    ],
  }
}

const docs = [
  doc('1', '2026-04-01', 'asha', '100.00'),
  doc('2', '2026-04-05', 'ravi', '110.00'),
  doc('3', '2026-04-03', 'asha', '105.00'),
  doc('4', '2026-04-09', 'asha', '999.00', 'cover'),
]

describe('collectItemPrices', () => {
  test('lists the newest prices of one item first, up to the limit', () => {
    const prices = collectItemPrices(docs, { itemId: 'phone', limit: 2 })
    expect(prices.map((price) => price.number)).toEqual(['2', '3'])
    expect(prices[0]).toMatchObject({ partyName: 'RAVI', rate: '110.00' })
  })

  test('keeps to one party, or leaves that party out', () => {
    const only = collectItemPrices(docs, {
      itemId: 'phone',
      partyId: 'asha',
      limit: 5,
    })
    const others = collectItemPrices(docs, {
      itemId: 'phone',
      exceptPartyId: 'asha',
      limit: 5,
    })
    expect(only.map((price) => price.number)).toEqual(['3', '1'])
    expect(others.map((price) => price.number)).toEqual(['2'])
  })
})

describe('loadItemPrices', () => {
  const list = async (
    _company: string,
    query: Parameters<typeof collectItemPrices>[1],
  ) => collectItemPrices(docs, query)

  test('splits the prices of the chosen party from everyone else', async () => {
    const prices = await loadItemPrices(list, 'c', {
      itemId: 'phone',
      partyId: 'asha',
    })
    expect(prices.party.map((price) => price.number)).toEqual(['3', '1'])
    expect(prices.others.map((price) => price.number)).toEqual(['2'])
  })

  test('puts every price under others when no party is chosen', async () => {
    const prices = await loadItemPrices(list, 'c', { itemId: 'phone' })
    expect(prices.party).toEqual([])
    expect(prices.others).toHaveLength(3)
  })
})

describe('rateFromPrice', () => {
  const price = {
    rate: '118.00',
    gstRate: '18.00',
    taxMode: 'inclusive' as const,
  }

  test('keeps the rate when both bills price the same way', () => {
    expect(rateFromPrice(price, 'inclusive', '18.00')).toBe('118.00')
  })

  test('takes GST out for a bill priced before GST', () => {
    expect(rateFromPrice(price, 'exclusive', '18.00')).toBe('100.00')
  })

  test('adds GST for a bill priced with GST', () => {
    expect(
      rateFromPrice(
        { ...price, rate: '100.00', taxMode: 'exclusive' },
        'inclusive',
        '5.00',
      ),
    ).toBe('105.00')
  })
})
