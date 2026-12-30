import { describe, expect, it } from 'vitest'

import { filterOrders, sumAmounts } from '#/features/documents/order-list.ts'

const rows = [
  { id: '1', number: 'QT-1', party: 'Asha', date: '2026-04-02', at: 1 },
  { id: '2', number: 'QT-2', party: 'Ravi', date: '2026-12-02', at: 2 },
  { id: '3', number: 'QT-3', party: 'Ravi', date: '2026-12-02', at: 3 },
].map((row) => ({ ...row, createdAt: new Date(row.at) }))

describe('filterOrders', () => {
  it('searches number and party, keeps the period, newest first', () => {
    const ids = (search: string, range = {}) =>
      filterOrders(rows, { search, range }, (row) => row).map((row) => row.id)
    expect(ids('')).toEqual(['3', '2', '1'])
    expect(ids(' ravi ')).toEqual(['3', '2'])
    expect(ids('qt-1')).toEqual(['1'])
    expect(ids('', { endDate: '2026-04-30' })).toEqual(['1'])
    expect(ids('', { startDate: '2026-12-02' })).toEqual(['3', '2'])
  })
})

describe('sumAmounts', () => {
  it('adds exactly', () => {
    expect(sumAmounts([{ totalAmount: '0.10' }, { totalAmount: '0.20' }])).toBe(
      '0.30',
    )
  })
})
