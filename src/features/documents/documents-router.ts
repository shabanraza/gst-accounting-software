import { z } from 'zod'

import { getAttachmentStorage } from '#/features/documents/attachment-storage.ts'
import {
  listBillAttachments,
  listSaleAttachments,
  readAttachment,
  storeBillAttachment,
  storeSaleAttachment,
} from '#/features/documents/bill-attachments.ts'
import { nextDocumentNumber } from '#/features/documents/document-sequence-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'
import { DomainError } from '#/lib/domain-error.ts'
import { base64ToBytes, bytesToBase64 } from '#/lib/file-type.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { DocumentAttachmentRepository } from '#/features/documents/document-attachment-service.ts'
import type { DocumentSequenceRepository } from '#/features/documents/document-sequence-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import type { SalesInvoiceRepository } from '#/features/sales/sales-invoice-service.ts'

const nextNumberInputSchema = z.object({
  companyId: z.string().uuid(),
  financialYearId: z.string().min(1),
  voucherType: z.enum(['sales', 'purchase', 'receipt', 'payment', 'expense']),
  series: z.string().min(1),
  padLength: z.number().int().min(0).optional(),
})

const uploadAttachmentInputSchema = z.object({
  companyId: z.string().uuid(),
  // The names the released mobile app already sends.
  linkedDocumentType: z.literal('purchase_bill'),
  linkedDocumentId: z.string().uuid(),
  originalFilename: z.string().min(1),
  contentType: z.string().min(1),
  contentBase64: z.string().min(1).max(14_000_000),
  sizeBytes: z.number().int().min(0).optional(),
})

export const createDocumentsRouter = (
  sequences: DocumentSequenceRepository,
  attachments: DocumentAttachmentRepository,
  bills: PurchaseBillRepository,
  invoices: Pick<SalesInvoiceRepository, 'findById'>,
) =>
  ({
    nextNumber: capabilityProcedure('view')
      .input(nextNumberInputSchema)
      .mutation(({ input }) => {
        return nextDocumentNumber(sequences, input)
      }),
    uploadAttachment: capabilityProcedure('post_purchase')
      .input(uploadAttachmentInputSchema)
      .mutation(async ({ input }) => {
        const bill = await bills.findById(input.linkedDocumentId)
        if (!bill || bill.companyId !== input.companyId) {
          throw new Error('Linked purchase bill not found for company')
        }
        return storeBillAttachment(attachments, await getAttachmentStorage(), {
          companyId: input.companyId,
          billId: input.linkedDocumentId,
          filename: input.originalFilename,
          body: base64ToBytes(input.contentBase64),
        })
      }),
    uploadSaleAttachment: capabilityProcedure('post_sales')
      .input(
        z.object({
          companyId: z.string().uuid(),
          invoiceId: z.string().uuid(),
          originalFilename: z.string().min(1),
          contentBase64: z.string().min(1).max(14_000_000),
        }),
      )
      .mutation(async ({ input }) => {
        const invoice = await invoices.findById(input.invoiceId)
        if (!invoice || invoice.companyId !== input.companyId) {
          throw new DomainError('Sale not found for company')
        }
        return storeSaleAttachment(attachments, await getAttachmentStorage(), {
          companyId: input.companyId,
          invoiceId: input.invoiceId,
          filename: input.originalFilename,
          body: base64ToBytes(input.contentBase64),
        })
      }),
    listSaleAttachments: capabilityProcedure('view')
      .input(
        z.object({
          companyId: z.string().uuid(),
          invoiceId: z.string().uuid(),
        }),
      )
      .query(({ input }) =>
        listSaleAttachments(attachments, input.companyId, input.invoiceId),
      ),
    listAttachments: capabilityProcedure('view')
      .input(z.object({ companyId: z.string().uuid(), billId: z.string().uuid() }))
      .query(({ input }) =>
        listBillAttachments(attachments, input.companyId, input.billId),
      ),
    downloadAttachment: capabilityProcedure('view')
      .input(z.object({ companyId: z.string().uuid(), id: z.string().uuid() }))
      .mutation(async ({ input }) => {
        const file = await readAttachment(
          attachments,
          await getAttachmentStorage(),
          input,
        )
        return {
          filename: file.filename,
          contentType: file.contentType,
          contentBase64: bytesToBase64(file.body),
        }
      }),
  }) satisfies TRPCRouterRecord
