import { beforeEach, describe, expect, test } from 'vitest'

import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { createReportCentreRouter } from '#/features/reports/report-router.ts'
import { InMemoryReportRepository } from '#/features/reports/report-sources.ts'
import { seedReportWorld } from '#/features/reports/report-test-world.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

const userId = crypto.randomUUID()

async function caller() {
  const world = await seedReportWorld()
  const api = createTRPCRouter({
    centre: createReportCentreRouter(
      new InMemoryReportRepository(world.reports),
    ),
  }).createCaller({
    session: {
      user: { id: userId, email: 'user@example.com', name: 'Test User' },
      session: { id: crypto.randomUUID(), userId },
    },
    request: new Request('http://localhost/api/trpc'),
  }).centre
  return { api, companyId: world.companyId }
}

beforeEach(resetMembershipRepositoryForTests)

const join = (companyId: string) =>
  membershipRepository.create({
    id: crypto.randomUUID(),
    companyId,
    userId,
    role: 'owner',
    createdAt: new Date(),
  })

describe('report centre router', () => {
  test('answers for a member of the company only', async () => {
    const { api, companyId } = await caller()
    const query = { companyId, report: 'sale-register' } as const
    await expect(api.run(query)).rejects.toThrow()
    await join(companyId)
    expect((await api.run(query)).rowCount).toBeGreaterThan(0)
  })

  test('refuses a period that ends before it starts and oversized pages', async () => {
    const { api, companyId } = await caller()
    await join(companyId)
    const query = { companyId, report: 'sale-register' } as const
    await expect(
      api.run({ ...query, from: '2026-05-02', to: '2026-05-01' }),
    ).rejects.toThrow('on or after')
    await expect(api.run({ ...query, limit: 5000 })).rejects.toThrow()
  })
})
