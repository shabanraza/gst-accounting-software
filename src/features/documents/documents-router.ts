import { z } from 'zod'

import { getAttachmentStorage } from '#/features/documents/attachment-storage.ts'
import {
  listBillAttachments,
  readAttachment,
  storeBillAttachment,
} from '#/features/documents/bill-attachments.ts'
import { nextDocumentNumber } from '#/features/documents/document-sequence-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { DocumentAttachmentRepository } from '#/features/documents/document-attachment-service.ts'
import type { DocumentSequenceRepository } from '#/features/documents/document-sequence-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'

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
          contentType: input.contentType,
          body: Uint8Array.from(atob(input.contentBase64), (char) =>
            char.charCodeAt(0),
          ),
        })
      }),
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
        let binary = ''
        for (const byte of file.body) binary += String.fromCharCode(byte)
        return {
          filename: file.filename,
          contentType: file.contentType,
          contentBase64: btoa(binary),
        }
      }),
  }) satisfies TRPCRouterRecord
