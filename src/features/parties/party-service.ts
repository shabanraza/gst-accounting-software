import { DomainError } from '#/lib/domain-error.ts'
import {
  resolvePartyBillingAddress,
  resolvePartyShippingAddress,
} from '#/features/parties/party-address.ts'

export type PartyType = 'customer' | 'supplier' | 'both'

/** How a registered party pays GST; a composition dealer charges none. */
export type PartyGstType = '' | 'regular' | 'composition'

export type PartyContactFields = {
  pan?: string
  addressLine1?: string
  addressLine2?: string
  city?: string
  pincode?: string
  contactPhone?: string
  contactEmail?: string
  billingAddress?: string
  shippingAddress?: string
}

export type CreatePartyInput = PartyContactFields & {
  companyId: string
  name: string
  partyType: PartyType
  gstin: string | null
  stateCode: string
  creditLimit: string | null
  paymentTermsDays: number
  priceListId?: string | null
  /** Sold at items' wholesale rates. */
  wholesalePrice?: boolean
  partyGroup?: string
  /** Where reminders go, when it is not the phone number. */
  whatsappNumber?: string
  gstType?: PartyGstType
  receivableAccountId: string | null
  payableAccountId: string | null
  /** Counter sales without a named customer; always paid in full. */
  isWalkIn?: boolean
}

export type UpdatePartyInput = PartyContactFields & {
  id: string
  companyId: string
  name: string
  partyType: PartyType
  gstin: string | null
  stateCode: string
  creditLimit: string | null
  paymentTermsDays: number
  priceListId?: string | null
  /** Sold at items' wholesale rates. */
  wholesalePrice?: boolean
  partyGroup?: string
  /** Where reminders go, when it is not the phone number. */
  whatsappNumber?: string
  gstType?: PartyGstType
}

export type PartyRecord = CreatePartyInput & {
  id: string
  createdAt: Date
}

export interface PartyRepository {
  findById: (id: string) => Promise<PartyRecord | null>
  findByCompanyAndName: (
    companyId: string,
    name: string,
  ) => Promise<PartyRecord | null>
  create: (party: PartyRecord) => Promise<PartyRecord>
  update: (party: PartyRecord) => Promise<PartyRecord>
  listByCompanyId: (companyId: string) => Promise<Array<PartyRecord>>
}

export class DuplicatePartyNameError extends DomainError {
  constructor(name: string) {
    super(`Party already exists for this company: ${name}`)
    this.name = 'DuplicatePartyNameError'
  }
}

export class InvalidPartyMappingError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidPartyMappingError'
  }
}

export class PartyNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Party not found: ${id}`)
    this.name = 'PartyNotFoundError'
  }
}

function normalizeGstin(gstin: string | null): string | null {
  const normalized = gstin?.trim().toUpperCase() ?? null

  return normalized && normalized.length > 0 ? normalized : null
}

function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ')
}

function normalizePartyFields(input: PartyContactFields): PartyContactFields {
  return {
    pan: input.pan?.trim().toUpperCase() ?? '',
    addressLine1: input.addressLine1?.trim() ?? '',
    addressLine2: input.addressLine2?.trim() ?? '',
    city: input.city?.trim() ?? '',
    pincode: input.pincode?.trim() ?? '',
    contactPhone: input.contactPhone?.trim() ?? '',
    contactEmail: input.contactEmail?.trim() ?? '',
    billingAddress: resolvePartyBillingAddress(input),
    shippingAddress: resolvePartyShippingAddress(input),
  }
}

function assertPartyMappings(input: CreatePartyInput) {
  if (
    (input.partyType === 'customer' || input.partyType === 'both') &&
    !input.receivableAccountId
  ) {
    throw new InvalidPartyMappingError(
      'Customer parties require a receivable account mapping',
    )
  }

  if (
    (input.partyType === 'supplier' || input.partyType === 'both') &&
    !input.payableAccountId
  ) {
    throw new InvalidPartyMappingError(
      'Supplier parties require a payable account mapping',
    )
  }
}

export async function createParty(
  repository: PartyRepository,
  input: CreatePartyInput,
): Promise<PartyRecord> {
  const name = normalizeName(input.name)

  if (!name) {
    throw new InvalidPartyMappingError('Party name is required')
  }

  assertPartyMappings(input)

  const existing = await repository.findByCompanyAndName(input.companyId, name)

  if (existing) {
    throw new DuplicatePartyNameError(name)
  }

  const contactFields = normalizePartyFields(input)

  return repository.create({
    ...input,
    ...contactFields,
    name,
    gstin: normalizeGstin(input.gstin),
    priceListId: input.priceListId ?? null,
    wholesalePrice: input.wholesalePrice ?? false,
    partyGroup: normalizeName(input.partyGroup ?? ''),
    whatsappNumber: input.whatsappNumber?.trim() ?? '',
    gstType: input.gstin ? (input.gstType ?? '') : '',
    id: crypto.randomUUID(),
    createdAt: new Date(),
  })
}

export const WALK_IN_CUSTOMER_NAME = 'Walk-in customer'

/** The company's walk-in customer, added the first time the counter needs it. */
export async function ensureWalkInCustomer(
  repository: PartyRepository,
  input: {
    companyId: string
    stateCode: string
    receivableAccountId: string
  },
): Promise<{ party: PartyRecord; created: boolean }> {
  const find = async () =>
    (await repository.listByCompanyId(input.companyId)).find(
      (party) => party.isWalkIn,
    )
  const existing = await find()
  if (existing) return { party: existing, created: false }

  const named = await repository.findByCompanyAndName(
    input.companyId,
    WALK_IN_CUSTOMER_NAME,
  )
  if (named && named.partyType !== 'supplier') {
    const party = await repository.update({ ...named, isWalkIn: true })
    return { party, created: false }
  }
  try {
    const party = await createParty(repository, {
      companyId: input.companyId,
      name: named ? `${WALK_IN_CUSTOMER_NAME} (counter)` : WALK_IN_CUSTOMER_NAME,
      partyType: 'customer',
      gstin: null,
      stateCode: input.stateCode,
      creditLimit: null,
      paymentTermsDays: 0,
      receivableAccountId: input.receivableAccountId,
      payableAccountId: null,
      isWalkIn: true,
    })
    return { party, created: true }
  } catch (error) {
    // Two counters opened at once: the other one has just added it.
    const added = await find()
    if (added) return { party: added, created: false }
    throw error
  }
}

export async function updateParty(
  repository: PartyRepository,
  input: UpdatePartyInput,
): Promise<PartyRecord> {
  const existing = await repository.findById(input.id)

  if (!existing || existing.companyId !== input.companyId) {
    throw new PartyNotFoundError(input.id)
  }

  const name = normalizeName(input.name)

  if (!name) {
    throw new InvalidPartyMappingError('Party name is required')
  }

  const duplicate = await repository.findByCompanyAndName(input.companyId, name)

  if (duplicate && duplicate.id !== input.id) {
    throw new DuplicatePartyNameError(name)
  }

  const contactFields = normalizePartyFields(input)

  return repository.update({
    ...existing,
    ...input,
    ...contactFields,
    name,
    gstin: normalizeGstin(input.gstin),
    priceListId: input.priceListId ?? null,
    wholesalePrice: input.wholesalePrice ?? existing.wholesalePrice ?? false,
    partyGroup: normalizeName(input.partyGroup ?? existing.partyGroup ?? ''),
    whatsappNumber: (
      input.whatsappNumber ??
      existing.whatsappNumber ??
      ''
    ).trim(),
    gstType: input.gstin ? (input.gstType ?? existing.gstType ?? '') : '',
    receivableAccountId: existing.receivableAccountId,
    payableAccountId: existing.payableAccountId,
  })
}

export async function listPartiesByCompany(
  repository: PartyRepository,
  companyId: string,
): Promise<Array<PartyRecord>> {
  return repository.listByCompanyId(companyId)
}
