import { beforeEach, describe, expect, test } from 'vitest'

import { InMemoryAuditLogRepository } from '#/features/audit/audit-store.ts'
import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { createPartiesRouter } from '#/features/parties/party-router.ts'
import { InMemoryPartyRepository } from '#/features/parties/party-store.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

import type { TRPCContext } from '#/integrations/trpc/init.ts'

const userId = crypto.randomUUID()
const companyId = crypto.randomUUID()
const context: TRPCContext = {
  session: {
    user: { id: userId, email: 'user@example.com', name: 'Test User' },
    session: { id: crypto.randomUUID(), userId },
  },
  request: new Request('http://localhost/api/trpc'),
}

const details = {
  companyId,
  name: 'Noor Retailers',
  partyType: 'customer' as const,
  stateCode: '27',
  creditLimit: null,
  paymentTermsDays: 30,
}
const newParty = {
  ...details,
  receivableAccountId: crypto.randomUUID(),
  payableAccountId: null,
}

let repository: InMemoryPartyRepository

function makeCaller() {
  // Opening balances are not touched by create and update.
  const router = createTRPCRouter({
    parties: createPartiesRouter(
      repository,
      new InMemoryAuditLogRepository(),
      {} as Parameters<typeof createPartiesRouter>[2],
      {} as Parameters<typeof createPartiesRouter>[3],
    ),
  })
  return router.createCaller(context)
}

beforeEach(async () => {
  resetMembershipRepositoryForTests()
  await membershipRepository.create({
    id: crypto.randomUUID(),
    companyId,
    userId,
    role: 'owner',
    createdAt: new Date(),
  })
  repository = new InMemoryPartyRepository()
})

describe('party GSTIN check', () => {
  test('rejects a new party whose GSTIN check digit is wrong', async () => {
    await expect(
      makeCaller().parties.create({ ...newParty, gstin: '27AAPFU0939F1ZX' }),
    ).rejects.toThrow('GSTIN check digit is wrong')
    expect(await repository.listByCompanyId(companyId)).toEqual([])
  })

  test('stores a valid GSTIN without spaces, in capitals', async () => {
    const party = await makeCaller().parties.create({
      ...newParty,
      gstin: ' 27aapfu 0939f1zv ',
    })

    expect(party.gstin).toBe('27AAPFU0939F1ZV')
  })

  test('rejects changing a party to a wrong GSTIN', async () => {
    const caller = makeCaller()
    const party = await caller.parties.create({ ...newParty, gstin: null })

    await expect(
      caller.parties.update({
        ...details,
        id: party.id,
        gstin: '27AAPFU0939F1ZX',
      }),
    ).rejects.toThrow('GSTIN check digit is wrong')
  })

  test('still lets other details change on a party saved with a bad GSTIN', async () => {
    const party = await repository.create({
      ...(await makeCaller().parties.create({ ...newParty, gstin: null })),
      id: crypto.randomUUID(),
      name: 'Old Import',
      gstin: '27AAPFU0939F1ZX',
    })

    const updated = await makeCaller().parties.update({
      ...details,
      id: party.id,
      name: 'Old Import',
      gstin: '27AAPFU0939F1ZX',
      contactPhone: '9800000000',
    })

    expect(updated.contactPhone).toBe('9800000000')
  })
})

describe('customers outside India', () => {
  test('cannot have a GSTIN', async () => {
    await expect(
      makeCaller().parties.create({
        ...newParty,
        stateCode: '96',
        gstin: '27AAPFU0939F1ZV',
      }),
    ).rejects.toThrow('A customer outside India cannot have a GSTIN.')
  })

  test('cannot be suppliers', async () => {
    await expect(
      makeCaller().parties.create({
        ...newParty,
        partyType: 'supplier',
        receivableAccountId: null,
        payableAccountId: crypto.randomUUID(),
        stateCode: '96',
        gstin: null,
      }),
    ).rejects.toThrow('Only customers can be outside India.')
  })
})
