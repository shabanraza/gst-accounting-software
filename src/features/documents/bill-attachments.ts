import { createDocumentAttachment } from '#/features/documents/document-attachment-service.ts'
import type {
  DocumentAttachmentRepository,
  ObjectStorageAdapter,
} from '#/features/documents/document-attachment-service.ts'
import { DomainError } from '#/lib/domain-error.ts'

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const BILL = 'purchase_bill'

function safeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop()?.trim() || 'attachment'
  return base.replace(/[^\w.\- ()]/g, '_').slice(0, 200) || 'attachment'
}

/** The file is written first, so a saved record always has its bytes. */
export async function storeBillAttachment(
  attachments: DocumentAttachmentRepository,
  storage: ObjectStorageAdapter,
  input: {
    companyId: string
    billId: string
    filename: string
    contentType: string
    body: Uint8Array
  },
) {
  if (input.body.byteLength > MAX_UPLOAD_BYTES) {
    throw new DomainError('Attach a file of 10 MB or less')
  }
  const filename = safeFilename(input.filename)
  const storageKey = `attachments/${input.companyId}/${BILL}/${crypto.randomUUID()}/${filename}`
  await storage.putObject({
    key: storageKey,
    body: input.body,
    contentType: input.contentType,
  })
  return createDocumentAttachment(attachments, {
    companyId: input.companyId,
    linkedDocumentType: BILL,
    linkedDocumentId: input.billId,
    storageKey,
    originalFilename: filename,
    contentType: input.contentType,
    sizeBytes: input.body.byteLength,
  })
}

export function listBillAttachments(
  attachments: DocumentAttachmentRepository,
  companyId: string,
  billId: string,
) {
  return attachments.listByDocument(companyId, BILL, billId)
}

/** Editing a bill replaces it with a new one; its files go with it. */
export function moveBillAttachments(
  attachments: DocumentAttachmentRepository,
  companyId: string,
  fromBillId: string,
  toBillId: string,
) {
  return attachments.moveDocument(companyId, BILL, fromBillId, toBillId)
}

export async function readAttachment(
  attachments: DocumentAttachmentRepository,
  storage: ObjectStorageAdapter,
  input: { companyId: string; id: string },
) {
  const record = await attachments.findById(input.id)
  const body =
    record?.companyId === input.companyId
      ? await storage.getObject(record.storageKey)
      : null
  if (!record || !body) throw new DomainError('File not found')
  return {
    filename: record.originalFilename,
    contentType: record.contentType,
    body,
  }
}
