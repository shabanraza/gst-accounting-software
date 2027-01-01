import { createDocumentAttachment } from '#/features/documents/document-attachment-service.ts'
import type {
  DocumentAttachmentRepository,
  ObjectStorageAdapter,
} from '#/features/documents/document-attachment-service.ts'
import { DomainError } from '#/lib/domain-error.ts'
import { sniffFileType } from '#/lib/file-type.ts'

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024
const BILL = 'purchase_bill'
const SALE = 'sales_invoice'

function safeFilename(filename: string): string {
  const base = filename.split(/[/\\]/).pop()?.trim() || 'attachment'
  return base.replace(/[^\w.\- ()]/g, '_').slice(0, 200) || 'attachment'
}

type UploadedFile = {
  companyId: string
  filename: string
  body: Uint8Array
}

/**
 * The file is written first, so a saved record always has its bytes. Its type
 * comes from the bytes: only pictures and PDFs are kept.
 */
async function storeAttachment(
  attachments: DocumentAttachmentRepository,
  storage: ObjectStorageAdapter,
  type: string,
  documentId: string,
  input: UploadedFile,
) {
  if (input.body.byteLength > MAX_UPLOAD_BYTES) {
    throw new DomainError('Attach a file of 10 MB or less')
  }
  const contentType = sniffFileType(input.body)
  if (!contentType) throw new DomainError('Attach a photo or PDF')
  const filename = safeFilename(input.filename)
  const storageKey = `attachments/${input.companyId}/${type}/${crypto.randomUUID()}/${filename}`
  await storage.putObject({ key: storageKey, body: input.body, contentType })
  return createDocumentAttachment(attachments, {
    companyId: input.companyId,
    linkedDocumentType: type,
    linkedDocumentId: documentId,
    storageKey,
    originalFilename: filename,
    contentType,
    sizeBytes: input.body.byteLength,
  })
}

export function storeBillAttachment(
  attachments: DocumentAttachmentRepository,
  storage: ObjectStorageAdapter,
  input: UploadedFile & { billId: string },
) {
  return storeAttachment(attachments, storage, BILL, input.billId, input)
}

export function storeSaleAttachment(
  attachments: DocumentAttachmentRepository,
  storage: ObjectStorageAdapter,
  input: UploadedFile & { invoiceId: string },
) {
  return storeAttachment(attachments, storage, SALE, input.invoiceId, input)
}

export function listBillAttachments(
  attachments: DocumentAttachmentRepository,
  companyId: string,
  billId: string,
) {
  return attachments.listByDocument(companyId, BILL, billId)
}

export function listSaleAttachments(
  attachments: DocumentAttachmentRepository,
  companyId: string,
  invoiceId: string,
) {
  return attachments.listByDocument(companyId, SALE, invoiceId)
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

/** The same for an edited sale. */
export function moveSaleAttachments(
  attachments: DocumentAttachmentRepository,
  companyId: string,
  fromInvoiceId: string,
  toInvoiceId: string,
) {
  return attachments.moveDocument(companyId, SALE, fromInvoiceId, toInvoiceId)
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
