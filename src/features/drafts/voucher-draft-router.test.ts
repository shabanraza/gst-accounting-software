import { beforeEach, describe, expect, test } from 'vitest'

import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { createVoucherDraftRouter } from '#/features/drafts/voucher-draft-router.ts'
import { InMemoryVoucherDraftRepository } from '#/features/drafts/voucher-draft-store.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

const userId = crypto.randomUUID()
const companyId = crypto.randomUUID()
const otherCompanyId = crypto.randomUUID()

const callerFor = (drafts: InMemoryVoucherDraftRepository) =>
  createTRPCRouter({
    drafts: createVoucherDraftRouter(drafts),
  }).createCaller({
    session: {
      user: { id: userId, email: 'owner@example.com', name: 'Owner' },
      session: { id: crypto.randomUUID(), userId },
    },
    request: new Request('http://localhost/api/trpc'),
  })

const draft = {
  partyName: '',
  totalAmount: '0.00',
  form: { partyId: '', lines: [] },
}

beforeEach(async () => {
  resetMembershipRepositoryForTests()
  for (const company of [companyId, otherCompanyId]) {
    await membershipRepository.create({
      id: crypto.randomUUID(),
      companyId: company,
      userId,
      role: 'owner',
      createdAt: new Date(),
    })
  }
})

describe('voucher drafts', () => {
  test('are saved, reopened, changed and deleted within a company', async () => {
    const drafts = new InMemoryVoucherDraftRepository()
    const caller = callerFor(drafts)
    const saved = await caller.drafts.saveSale({ companyId, ...draft })
    const again = await caller.drafts.saveSale({
      companyId,
      ...draft,
      id: saved.id,
      partyName: 'Ravi',
    })
    expect(again.id).toBe(saved.id)
    expect(
      await caller.drafts.list({ companyId, kind: 'sales' }),
    ).toMatchObject([{ id: saved.id, partyName: 'Ravi' }])
    expect(await caller.drafts.list({ companyId, kind: 'purchase' })).toEqual(
      [],
    )
    await expect(
      caller.drafts.get({ companyId: otherCompanyId, id: saved.id }),
    ).rejects.toThrow()
    await expect(
      caller.drafts.saveSale({
        companyId: otherCompanyId,
        ...draft,
        id: saved.id,
      }),
    ).rejects.toThrow()
    await caller.drafts.deletePurchase({ companyId, id: saved.id })
    expect((await caller.drafts.get({ companyId, id: saved.id })).id).toBe(
      saved.id,
    )
    await caller.drafts.deleteSale({ companyId, id: saved.id })
    expect(await caller.drafts.list({ companyId, kind: 'sales' })).toEqual([])
  })
})
