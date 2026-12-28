import { describe, expect, test } from 'vitest'

import { findItemGroup, listItemGroups } from './item-groups.ts'

describe('listItemGroups', () => {
  test("adds the company's own groups after the standard ones", () => {
    const groups = listItemGroups(['Chargers', 'Mobiles', '', 'Covers'])
    expect(groups.slice(0, 1)).toEqual(['Fabrics'])
    expect(groups.slice(-2)).toEqual(['Chargers', 'Covers'])
    expect(groups.filter((group) => group === 'Mobiles')).toHaveLength(1)
    expect(groups).not.toContain('')
  })

  test('lists a group once whatever its case', () => {
    const groups = listItemGroups(['Chargers', 'chargers', 'MOBILES'])
    expect(groups.filter((g) => /chargers/i.test(g))).toEqual(['Chargers'])
    expect(groups.filter((g) => /mobiles/i.test(g))).toEqual(['Mobiles'])
  })
})

describe('findItemGroup', () => {
  test('a typed name reuses the group already there', () => {
    expect(findItemGroup(['Mobiles'], ' mobiles ')).toBe('Mobiles')
  })

  test('a new name is kept as typed, with spaces tidied', () => {
    expect(findItemGroup(['Mobiles'], '  Phone   Covers ')).toBe('Phone Covers')
  })
})
