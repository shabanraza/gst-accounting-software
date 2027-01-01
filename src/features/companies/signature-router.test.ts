import { beforeEach, describe, expect, it } from 'vitest'

import { InMemoryAuditLogRepository } from '#/features/audit/audit-store.ts'
import { createCompany } from '#/features/companies/company-service.ts'
import { InMemoryCompanyRepository } from '#/features/companies/company-store.ts'
import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { createSignatureRouter } from '#/features/companies/signature-router.ts'
import { toPrintCompany } from '#/features/documents/voucher-print-mappers.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

import type { CompanyRole } from '#/features/companies/membership-service.ts'

const userId = crypto.randomUUID()
const png = btoa('\x89PNG\r\n\x1a\nxxxx')

async function setup(role: CompanyRole = 'owner') {
  const companies = new InMemoryCompanyRepository()
  const make = (tradeName: string) =>
    createCompany(companies, {
      accountId: userId,
      legalName: tradeName,
      tradeName,
      gstin: null,
      stateCode: '27',
      financialYearStart: '2026-04-01',
      businessType: 'retail',
    })
  const company = await make('Mine')
  const other = await make('Theirs')
  await membershipRepository.create({
    id: crypto.randomUUID(),
    companyId: company.id,
    userId,
    role,
    createdAt: new Date(),
  })
  const caller = createTRPCRouter({
    signature: createSignatureRouter(
      companies,
      new InMemoryAuditLogRepository(),
    ),
  }).createCaller({
    session: {
      user: { id: userId, email: 'a@example.com', name: 'A' },
      session: { id: crypto.randomUUID(), userId },
    },
    request: new Request('http://localhost/api/trpc'),
  })
  const saved = async (id: string) => (await companies.listByIds([id])).at(0)!
  return { caller, company, other, saved }
}

describe('signature image', () => {
  beforeEach(() => resetMembershipRepositoryForTests())

  it('saves the picture, prints it, and removes it', async () => {
    const { caller, company, saved } = await setup()
    await caller.signature.set({ companyId: company.id, contentBase64: png })
    const image = `data:image/png;base64,${png}`
    expect(toPrintCompany(await saved(company.id)).signatureImage).toBe(image)

    await caller.signature.remove({ companyId: company.id })
    expect((await saved(company.id)).signatureImage).toBe('')
  })

  it('refuses SVG and anything over 200 KB', async () => {
    const { caller, company } = await setup()
    await expect(
      caller.signature.set({
        companyId: company.id,
        contentBase64: btoa('<svg/>'),
      }),
    ).rejects.toThrow('PNG, JPG or WebP')
    await expect(
      caller.signature.set({
        companyId: company.id,
        contentBase64: btoa('\xff\xd8\xff' + 'a'.repeat(200 * 1024)),
      }),
    ).rejects.toThrow('too large')
  })

  it('needs company management rights in that company', async () => {
    const { caller, company, other } = await setup('billing')
    await expect(
      caller.signature.set({ companyId: company.id, contentBase64: png }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
    await expect(
      caller.signature.set({ companyId: other.id, contentBase64: png }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
