import { beforeEach, describe, expect, it } from 'vitest'

import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { InMemoryDocumentAttachmentRepository } from '#/features/documents/document-attachment-store.ts'
import { InMemoryDocumentSequenceRepository } from '#/features/documents/document-sequence-store.ts'
import { createDocumentsRouter } from '#/features/documents/documents-router.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

import type { CompanyRole } from '#/features/companies/membership-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import type { SalesInvoiceRepository } from '#/features/sales/sales-invoice-service.ts'

const userId = crypto.randomUUID()
const companyId = crypto.randomUUID()
const invoiceId = crypto.randomUUID()
const foreignInvoiceId = crypto.randomUUID()
const pdf = btoa('%PDF-1.7 hello')

async function setup(role: CompanyRole = 'billing') {
  await membershipRepository.create({
    id: crypto.randomUUID(),
    companyId,
    userId,
    role,
    createdAt: new Date(),
  })
  const owners: Record<string, string> = {
    [invoiceId]: companyId,
    [foreignInvoiceId]: crypto.randomUUID(),
  }
  const caller = createTRPCRouter({
    documents: createDocumentsRouter(
      new InMemoryDocumentSequenceRepository(),
      new InMemoryDocumentAttachmentRepository(),
      {} as PurchaseBillRepository,
      {
        findById: async (id: string) =>
          owners[id] ? { id, companyId: owners[id] } : null,
      } as unknown as SalesInvoiceRepository,
    ),
  }).createCaller({
    session: {
      user: { id: userId, email: 'a@example.com', name: 'A' },
      session: { id: crypto.randomUUID(), userId },
    },
    request: new Request('http://localhost/api/trpc'),
  })
  const upload = (id: string, contentBase64 = pdf) =>
    caller.documents.uploadSaleAttachment({
      companyId,
      invoiceId: id,
      originalFilename: 'po.pdf',
      contentBase64,
    })
  return { caller, upload }
}

describe('sale attachments', () => {
  beforeEach(() => resetMembershipRepositoryForTests())

  it('keeps a file with a sale and gives it back', async () => {
    const { caller, upload } = await setup()
    const saved = await upload(invoiceId)
    expect(
      await caller.documents.listSaleAttachments({ companyId, invoiceId }),
    ).toMatchObject([{ id: saved.id, contentType: 'application/pdf' }])
    expect(
      await caller.documents.downloadAttachment({ companyId, id: saved.id }),
    ).toMatchObject({ filename: 'po.pdf', contentBase64: pdf })
  })

  it('refuses another company’s sale and unsafe files', async () => {
    const { upload } = await setup()
    await expect(upload(foreignInvoiceId)).rejects.toThrow('not found')
    await expect(upload(invoiceId, btoa('<svg/>'))).rejects.toThrow(
      'photo or PDF',
    )
  })

  it('needs the right to post sales', async () => {
    const { upload } = await setup('readonly')
    await expect(upload(invoiceId)).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
  })
})
