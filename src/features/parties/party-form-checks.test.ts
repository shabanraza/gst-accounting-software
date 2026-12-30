import { describe, expect, test } from 'vitest'

import {
  emailProblem,
  findPartyMatches,
  listPartyGroups,
  panProblem,
  phoneProblem,
  pincodeProblem,
} from '#/features/parties/party-form-checks.ts'

import type { PartyRecord } from '#/features/parties/party-service.ts'

const party = (values: Partial<PartyRecord>) =>
  ({ gstin: null, contactPhone: '', ...values }) as PartyRecord

describe('party form checks', () => {
  test('phone numbers may carry a country code and spaces', () => {
    for (const value of ['', '9876543210', '+91 98765 43210', '020-24567890'])
      expect(phoneProblem(value)).toBeNull()
    for (const value of ['98765', '98765abcde', '12345678901234567'])
      expect(phoneProblem(value)).toBeTruthy()
  })

  test('email, PAN and PIN code', () => {
    expect(emailProblem('a@b.in')).toBeNull()
    expect(emailProblem('a@b')).toBeTruthy()
    expect(panProblem('abcde1234f')).toBeNull()
    expect(panProblem('ABCDE12345')).toBeTruthy()
    expect(pincodeProblem('411001')).toBeNull()
    expect(pincodeProblem('011001')).toBeTruthy()
  })

  test('finds a party already using the name, GSTIN or phone', () => {
    const asha = party({
      id: '1',
      name: 'Asha Traders',
      gstin: '27AAPFU0939F1ZV',
      contactPhone: '+91 98765 43210',
    })
    const typed = {
      name: ' asha  traders ',
      gstin: '27aapfu0939f1zv',
      phone: '09876543210',
    }
    expect(findPartyMatches([asha], typed)).toEqual({
      name: asha,
      gstin: asha,
      phone: asha,
    })
    expect(findPartyMatches([asha], { ...typed, id: '1' })).toEqual({})
    expect(
      findPartyMatches([asha], { name: 'Asha', gstin: '', phone: '' }),
    ).toEqual({})
  })

  test('lists each group once', () => {
    expect(
      listPartyGroups([
        party({ partyGroup: 'Retail' }),
        party({ partyGroup: 'Dealers' }),
        party({ partyGroup: 'Retail' }),
        party({}),
      ]),
    ).toEqual(['Dealers', 'Retail'])
  })
})
