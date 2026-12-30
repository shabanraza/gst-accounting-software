import { z } from 'zod'

import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  listPurchaseOrdersByCompany,
  resolvePurchaseDocumentNumber,
} from '#/features/purchases/purchase-order-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { DocumentSequenceRepository } from '#/features/documents/document-sequence-service.ts'
import type { PurchaseOrderRepository } from '#/features/purchases/purchase-order-service.ts'

const lineSchema = z.object({
  itemId: z.string().uuid(),
  description: z.string().min(1),
  quantity: z.string().min(1),
  unit: z.string().min(1),
  rate: z.string().min(1),
  gstRate: z.string().min(1),
  note: z.string().max(500).optional(),
})

const createInputSchema = z.object({
  companyId: z.string().uuid(),
  supplierId: z.string().uuid(),
  /** Blank takes the next number in the PO series. */
  orderNumber: z.string().optional(),
  financialYearId: z.string().min(1).optional(),
  orderDate: z.string().min(1),
  dueDate: z.union([z.string().date(), z.literal('')]).optional(),
  narration: z.string().optional(),
  lines: z.array(lineSchema).min(1),
})

const listInputSchema = z.object({
  companyId: z.string().uuid(),
})

export const createPurchaseOrdersRouter = (
  repository: PurchaseOrderRepository,
  sequences: DocumentSequenceRepository,
) =>
  ({
    list: capabilityProcedure('view').input(listInputSchema).query(({ input }) => {
      return listPurchaseOrdersByCompany(repository, input.companyId)
    }),
    create: capabilityProcedure('post_purchase')
      .input(createInputSchema)
      .mutation(async ({ input }) => {
        const orders = await repository.listByCompanyId(input.companyId)
        const orderNumber = await resolvePurchaseDocumentNumber(sequences, {
          companyId: input.companyId,
          financialYearId: input.financialYearId,
          series: 'PO',
          typed: input.orderNumber,
          used: orders.map((order) => order.orderNumber),
        })
        return createPurchaseOrder(repository, { ...input, orderNumber })
      }),
    cancel: capabilityProcedure('post_purchase')
      .input(listInputSchema.extend({ orderId: z.string().uuid() }))
      .mutation(({ input }) =>
        cancelPurchaseOrder(repository, input.companyId, input.orderId),
      ),
  }) satisfies TRPCRouterRecord
