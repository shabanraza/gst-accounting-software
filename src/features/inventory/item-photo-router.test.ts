import { beforeEach, describe, expect, it } from 'vitest'

import { InMemoryAuditLogRepository } from '#/features/audit/audit-store.ts'
import {
  membershipRepository,
  resetMembershipRepositoryForTests,
} from '#/features/companies/membership-store.ts'
import { InMemoryObjectStorageAdapter } from '#/features/documents/document-attachment-service.ts'
import { createItemPhotoRouter } from '#/features/inventory/item-photo-router.ts'
import { createItem, updateItem } from '#/features/inventory/item-service.ts'
import { InMemoryItemRepository } from '#/features/inventory/inventory-store.ts'
import { createTRPCRouter } from '#/integrations/trpc/init.ts'

import type { CompanyRole } from '#/features/companies/membership-service.ts'

const userId = crypto.randomUUID()
const companyId = crypto.randomUUID()
const otherCompanyId = crypto.randomUUID()
const jpeg = btoa('\xff\xd8\xffabc')

async function setup(role: CompanyRole = 'owner') {
  const items = new InMemoryItemRepository()
  const storage = new InMemoryObjectStorageAdapter()
  const fields = {
    name: 'Soap',
    hsnCode: '3401',
    gstRate: '18.00',
    baseUnit: 'Nos',
    purchaseRate: '10.00',
    saleRate: '12.00',
    tracksInventory: true,
  }
  const item = await createItem(items, { ...fields, companyId })
  const theirs = await createItem(items, {
    ...fields,
    companyId: otherCompanyId,
  })
  await membershipRepository.create({
    id: crypto.randomUUID(),
    companyId,
    userId,
    role,
    createdAt: new Date(),
  })
  const caller = createTRPCRouter({
    photos: createItemPhotoRouter(
      items,
      new InMemoryAuditLogRepository(),
      async () => storage,
    ),
  }).createCaller({
    session: {
      user: { id: userId, email: 'a@example.com', name: 'A' },
      session: { id: crypto.randomUUID(), userId },
    },
    request: new Request('http://localhost/api/trpc'),
  })
  return { caller, items, storage, item, theirs, fields }
}

describe('item photo', () => {
  beforeEach(() => resetMembershipRepositoryForTests())

  it('saves, serves and removes one photo', async () => {
    const { caller, items, storage, item, fields } = await setup()
    const input = { companyId, itemId: item.id }
    await caller.photos.set({ ...input, contentBase64: jpeg })
    const key = (await items.findById(item.id))!.photoKey!
    expect(key).toContain(`/${companyId}/`)
    expect(await caller.photos.get(input)).toEqual({
      dataUrl: `data:image/jpeg;base64,${jpeg}`,
    })

    // An edit of the item keeps its photo.
    await updateItem(items, { ...fields, companyId, itemId: item.id })
    expect((await items.findById(item.id))!.photoKey).toBe(key)

    await caller.photos.set({ ...input, contentBase64: jpeg })
    expect(await storage.getObject(key)).toBeNull()

    await caller.photos.remove(input)
    expect((await items.findById(item.id))!.photoKey).toBe('')
    expect(await caller.photos.get(input)).toBeNull()
  })

  it('refuses SVG and files over 1 MB', async () => {
    const { caller, item } = await setup()
    const input = { companyId, itemId: item.id }
    await expect(
      caller.photos.set({ ...input, contentBase64: btoa('<svg/>') }),
    ).rejects.toThrow('PNG, JPG or WebP')
    await expect(
      caller.photos.set({
        ...input,
        contentBase64: btoa('\xff\xd8\xff' + 'a'.repeat(1024 * 1024)),
      }),
    ).rejects.toThrow('too large')
  })

  it('never touches another company’s item', async () => {
    const { caller, theirs } = await setup()
    const input = { companyId, itemId: theirs.id }
    await expect(
      caller.photos.set({ ...input, contentBase64: jpeg }),
    ).rejects.toThrow('not found')
    await expect(caller.photos.get(input)).rejects.toThrow('not found')
    await expect(caller.photos.remove(input)).rejects.toThrow('not found')
    await expect(
      caller.photos.get({ companyId: otherCompanyId, itemId: theirs.id }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })

  it('lets a billing user see photos but not change them', async () => {
    const { caller, item } = await setup('billing')
    const input = { companyId, itemId: item.id }
    expect(await caller.photos.get(input)).toBeNull()
    await expect(
      caller.photos.set({ ...input, contentBase64: jpeg }),
    ).rejects.toMatchObject({ code: 'FORBIDDEN' })
  })
})
