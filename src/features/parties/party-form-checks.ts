import type { PartyRecord } from '#/features/parties/party-service.ts'

const digitsOf = (value: string) => value.replace(/\D/g, '')

/** The last ten digits, which are the same with and without +91 or 0. */
function phoneKey(value: string | undefined) {
  const digits = digitsOf(value ?? '')
  return digits.length >= 10 ? digits.slice(-10) : ''
}

export function phoneProblem(value: string): string | null {
  const text = value.trim()
  if (!text) return null
  const digits = digitsOf(text)
  return /^\+?[\d\s()-]+$/.test(text) &&
    digits.length >= 10 &&
    digits.length <= 15
    ? null
    : 'Enter a 10-digit phone number'
}

export function emailProblem(value: string): string | null {
  const text = value.trim()
  return !text || /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(text)
    ? null
    : 'Enter an email like name@example.com'
}

export function panProblem(value: string): string | null {
  const text = value.trim().toUpperCase()
  return !text || /^[A-Z]{5}\d{4}[A-Z]$/.test(text)
    ? null
    : 'PAN has 10 characters, like ABCDE1234F'
}

export function pincodeProblem(value: string): string | null {
  const text = value.trim()
  return !text || /^[1-9]\d{5}$/.test(text) ? null : 'PIN code has 6 digits'
}

export type PartyMatches = {
  name?: PartyRecord
  gstin?: PartyRecord
  phone?: PartyRecord
}

/** Saved parties that already use this name, GSTIN or phone number. */
export function findPartyMatches(
  parties: Array<PartyRecord>,
  entry: { id?: string; name: string; gstin: string; phone: string },
): PartyMatches {
  const others = parties.filter((party) => party.id !== entry.id)
  const name = entry.name.trim().replace(/\s+/g, ' ').toLowerCase()
  const gstin = entry.gstin.replace(/\s+/g, '').toUpperCase()
  const phone = phoneKey(entry.phone)
  return {
    name: name
      ? others.find((party) => party.name.toLowerCase() === name)
      : undefined,
    gstin: gstin ? others.find((party) => party.gstin === gstin) : undefined,
    phone: phone
      ? others.find((party) => phoneKey(party.contactPhone) === phone)
      : undefined,
  }
}

/** The groups in use, each once, in order. */
export function listPartyGroups(parties: Array<PartyRecord>): Array<string> {
  return [
    ...new Set(
      parties.map((party) => party.partyGroup ?? '').filter(Boolean),
    ),
  ].sort((left, right) => left.localeCompare(right))
}
