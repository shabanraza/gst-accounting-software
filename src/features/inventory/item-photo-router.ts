import { z } from 'zod'

import { recordMasterEvent } from '#/features/audit/audit-service.ts'
import { getAttachmentStorage } from '#/features/documents/attachment-storage.ts'
import { ItemNotFoundError } from '#/features/inventory/item-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'
import {
  assertImage,
  base64ToBytes,
  bytesToDataUrl,
  sniffFileType,
} from '#/lib/file-type.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { AuditLogRepository } from '#/features/audit/audit-service.ts'
import type { ObjectStorageAdapter } from '#/features/documents/document-attachment-service.ts'
import type {
  ItemRecord,
  ItemRepository,
} from '#/features/inventory/item-service.ts'

const MAX_PHOTO_BYTES = 1024 * 1024

const itemInput = z.object({
  companyId: z.string().uuid(),
  itemId: z.string().uuid(),
})

export const createItemPhotoRouter = (
  items: ItemRepository,
  audit: AuditLogRepository,
  getStorage: () => Promise<ObjectStorageAdapter> = getAttachmentStorage,
) => {
  async function findItem(companyId: string, itemId: string) {
    const item = await items.findById(itemId)
    if (!item || item.companyId !== companyId) {
      throw new ItemNotFoundError(itemId)
    }
    return item
  }

  /** Points the item at its new photo, then drops the old file. */
  async function replace(item: ItemRecord, photoKey: string, userId: string) {
    const oldKey = item.photoKey
    await items.update({ ...item, photoKey })
    if (oldKey) await (await getStorage()).deleteObject(oldKey)
    await recordMasterEvent(audit, {
      companyId: item.companyId,
      actorUserId: userId,
      action: 'item.updated',
      entityType: 'item',
      entityId: item.id,
      label: item.name,
    })
  }

  return {
    get: capabilityProcedure('view')
      .input(itemInput)
      .query(async ({ input }) => {
        const item = await findItem(input.companyId, input.itemId)
        // The key names the company it was stored for.
        if (!item.photoKey?.startsWith(`attachments/${input.companyId}/`)) {
          return null
        }
        const body = await (await getStorage()).getObject(item.photoKey)
        const type = body ? sniffFileType(body) : null
        return body && type ? { dataUrl: bytesToDataUrl(body, type) } : null
      }),
    set: capabilityProcedure('manage_inventory')
      .input(
        itemInput.extend({
          contentBase64: z.string().min(1).max(1_500_000),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const body = base64ToBytes(input.contentBase64)
        const contentType = assertImage(body, MAX_PHOTO_BYTES)
        const item = await findItem(input.companyId, input.itemId)
        const key = `attachments/${input.companyId}/item_photo/${crypto.randomUUID()}`
        await (await getStorage()).putObject({ key, body, contentType })
        await replace(item, key, ctx.userId)
      }),
    remove: capabilityProcedure('manage_inventory')
      .input(itemInput)
      .mutation(async ({ ctx, input }) => {
        const item = await findItem(input.companyId, input.itemId)
        await replace(item, '', ctx.userId)
      }),
  } satisfies TRPCRouterRecord
}
