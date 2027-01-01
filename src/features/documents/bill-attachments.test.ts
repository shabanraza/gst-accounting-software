import { describe, expect, it } from 'vitest'

import { InMemoryObjectStorageAdapter } from '#/features/documents/document-attachment-service.ts'
import { InMemoryDocumentAttachmentRepository } from '#/features/documents/document-attachment-store.ts'
import {
  listBillAttachments,
  moveBillAttachments,
  readAttachment,
  storeBillAttachment,
} from '#/features/documents/bill-attachments.ts'
import { createR2ObjectStorage } from '#/features/documents/attachment-storage.ts'

const file = {
  companyId: 'company-a',
  billId: 'bill-1',
  filename: '../photos/supplier bill.jpg',
  contentType: 'image/jpeg',
  body: new Uint8Array([0xff, 0xd8, 0xff]),
}

function setup() {
  return {
    attachments: new InMemoryDocumentAttachmentRepository(),
    storage: new InMemoryObjectStorageAdapter(),
  }
}

describe('bill attachments', () => {
  it('returns the stored bytes under a safe name', async () => {
    const { attachments, storage } = setup()
    const saved = await storeBillAttachment(attachments, storage, file)
    const read = await readAttachment(attachments, storage, {
      companyId: 'company-a',
      id: saved.id,
    })
    expect(read.filename).toBe('supplier bill.jpg')
    expect(read.contentType).toBe('image/jpeg')
    expect([...read.body]).toEqual([0xff, 0xd8, 0xff])
  })

  it('hides another company’s file', async () => {
    const { attachments, storage } = setup()
    const saved = await storeBillAttachment(attachments, storage, file)
    await expect(
      readAttachment(attachments, storage, {
        companyId: 'company-b',
        id: saved.id,
      }),
    ).rejects.toThrow('File not found')
    expect(await listBillAttachments(attachments, 'company-b', 'bill-1')).toEqual(
      [],
    )
  })

  it('follows a bill to its replacement', async () => {
    const { attachments, storage } = setup()
    await storeBillAttachment(attachments, storage, file)
    await moveBillAttachments(attachments, 'company-a', 'bill-1', 'bill-2')
    expect(await listBillAttachments(attachments, 'company-a', 'bill-1')).toEqual(
      [],
    )
    expect(
      await listBillAttachments(attachments, 'company-a', 'bill-2'),
    ).toHaveLength(1)
  })

  it('refuses anything but a picture or PDF, whatever it claims', async () => {
    const { attachments, storage } = setup()
    await expect(
      storeBillAttachment(attachments, storage, {
        ...file,
        body: new TextEncoder().encode('<svg/>'),
      }),
    ).rejects.toThrow('photo or PDF')
  })

  it('refuses a file over 10 MB', async () => {
    const { attachments, storage } = setup()
    await expect(
      storeBillAttachment(attachments, storage, {
        ...file,
        body: new Uint8Array(10 * 1024 * 1024 + 1),
      }),
    ).rejects.toThrow('10 MB')
  })

  it('keeps and reads bytes through an R2 bucket', async () => {
    const objects = new Map<string, Uint8Array>()
    const storage = createR2ObjectStorage({
      put: async (key, body) => void objects.set(key, body),
      get: async (key) => {
        const body = objects.get(key)
        return body
          ? { arrayBuffer: async () => new Uint8Array(body).buffer }
          : null
      },
      delete: async (key) => void objects.delete(key),
    })
    await storage.putObject({ key: 'k', body: file.body, contentType: 'x/y' })
    expect([...(await storage.getObject('k')) ?? []]).toEqual([0xff, 0xd8, 0xff])
    await storage.deleteObject('k')
    expect(await storage.getObject('k')).toBeNull()
    expect(await storage.getObject('missing')).toBeNull()
  })
})
