import { expect, test } from 'vitest'

import { selectParties } from '#/features/parties/party-list.ts'

import type { PartyRecord } from '#/features/parties/party-service.ts'

const party = (name: string, day: number, values: Partial<PartyRecord> = {}) =>
  ({
    id: name,
    name,
    partyType: 'customer',
    gstin: null,
    createdAt: new Date(2026, 0, day),
    ...values,
  }) as PartyRecord

const parties = [
  party('Zed', 1, { contactPhone: '+91 98765 43210' }),
  party('Asha', 2, { partyGroup: 'Retail' }),
  party('Mill', 3, { partyType: 'supplier', gstin: '27AAPFU0939F1ZV' }),
  party('Both Co', 4, { partyType: 'both' }),
]
const balances = new Map([
  ['Zed', '100.00'],
  ['Mill', '-900.00'],
])
const view = {
  search: '',
  filter: 'all',
  group: '',
  sort: 'name',
} as const
const names = (values: Partial<Parameters<typeof selectParties>[2]>) =>
  selectParties(parties, balances, { ...view, ...values }).map(
    (entry) => entry.name,
  )

test('sorts by name, size of balance or date added', () => {
  expect(names({})).toEqual(['Asha', 'Both Co', 'Mill', 'Zed'])
  expect(names({ sort: 'balance' })).toEqual(['Mill', 'Zed', 'Asha', 'Both Co'])
  expect(names({ sort: 'newest' })).toEqual(['Both Co', 'Mill', 'Asha', 'Zed'])
})

test('filters by balance, type, group and search', () => {
  expect(names({ filter: 'get' })).toEqual(['Zed'])
  expect(names({ filter: 'give' })).toEqual(['Mill'])
  expect(names({ filter: 'supplier' })).toEqual(['Both Co', 'Mill'])
  expect(names({ group: 'Retail' })).toEqual(['Asha'])
  expect(names({ search: '98765-432' })).toEqual(['Zed'])
  expect(names({ search: '27aapf' })).toEqual(['Mill'])
})
