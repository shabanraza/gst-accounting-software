import type { PartyRecord } from '#/features/parties/party-service.ts'

export type PartyFilter = 'all' | 'customer' | 'supplier' | 'get' | 'give'
export type PartySort = 'name' | 'balance' | 'newest'

const digitsOf = (value: string) => value.replace(/\D/g, '')

/** The parties to list. A party that is both counts as either type. */
export function selectParties(
  parties: Array<PartyRecord>,
  balanceById: ReadonlyMap<string, string>,
  view: {
    search: string
    filter: PartyFilter
    group: string
    sort: PartySort
  },
): Array<PartyRecord> {
  const text = view.search.trim().toLowerCase()
  const digits = /^[+\d\s()-]+$/.test(text) ? digitsOf(text) : ''
  const balanceOf = (party: PartyRecord) =>
    Number(balanceById.get(party.id) ?? 0)

  return parties
    .filter((party) => {
      if (view.group && party.partyGroup !== view.group) return false
      if (view.filter === 'get' && balanceOf(party) <= 0) return false
      if (view.filter === 'give' && balanceOf(party) >= 0) return false
      if (view.filter === 'customer' && party.partyType === 'supplier')
        return false
      if (view.filter === 'supplier' && party.partyType === 'customer')
        return false
      return (
        !text ||
        `${party.name} ${party.gstin ?? ''} ${party.city ?? ''}`
          .toLowerCase()
          .includes(text) ||
        (digits !== '' && digitsOf(party.contactPhone ?? '').includes(digits))
      )
    })
    .sort((left, right) => {
      if (view.sort === 'balance') {
        const byBalance = Math.abs(balanceOf(right)) - Math.abs(balanceOf(left))
        if (byBalance !== 0) return byBalance
      }
      if (view.sort === 'newest') {
        const byDate = right.createdAt.getTime() - left.createdAt.getTime()
        if (byDate !== 0) return byDate
      }
      return left.name.localeCompare(right.name)
    })
}
