import { z } from 'zod'
import { imeisSchema } from '#/features/inventory/imei.ts'
import { amountSchema } from '#/lib/amount-schema.ts'

import {
  itemPricesInputSchema,
  loadItemPrices,
} from '#/features/accounting/item-price-history.ts'
import { ensureSystemLedger } from '#/features/accounting/chart-of-accounts.ts'
import { recordDocumentEvent } from '#/features/audit/audit-service.ts'
import { recordPurchaseSummary } from '#/features/dashboard/dashboard-summary-service.ts'
import { postPurchaseBill } from '#/features/purchases/purchase-bill-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'
import { TRPCError } from '@trpc/server'

import type { TRPCRouterRecord } from '@trpc/server'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { PostingTransaction } from '#/features/accounting/posting-transaction.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'

const lineSchema = z.object({
  itemId: z.string().uuid(),
  description: z.string().min(1),
  quantity: z.string().min(1),
  unit: z.string().min(1),
  rate: z.string().min(1),
  gstRate: z.string().min(1),
  discountPercent: z.string().optional(),
  godownName: z.string().nullable().optional(),
  imeis: imeisSchema,
})

const optionalStateCodeSchema = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().length(2).optional(),
)

const postPurchaseBillInputSchema = z.object({
  companyId: z.string().uuid(),
  companyStateCode: z.string().length(2),
  companyGstin: z.string().nullable().optional(),
  companyAddressLine1: z.string().optional(),
  companyAddressLine2: z.string().optional(),
  companyCity: z.string().optional(),
  companyPincode: z.string().optional(),
  financialYearStart: z.string().min(1),
  supplierId: z.string().uuid(),
  supplierStateCode: optionalStateCodeSchema,
  placeOfSupply: optionalStateCodeSchema,
  supplierBillNumber: z.string().min(1),
  billDate: z.string().min(1),
  dueDate: z.string().optional(),
  taxMode: z.enum(['exclusive', 'inclusive']).optional(),
  reverseCharge: z.boolean().optional(),
  narration: z.string().optional(),
  freight: amountSchema,
  packing: amountSchema,
  roundOff: amountSchema,
  billDiscount: amountSchema,
  billDiscountBeforeGst: z.boolean().optional(),
  godownName: z.string().nullable().optional(),
  poReference: z.string().optional(),
  transportMode: z.string().optional(),
  vehicleNo: z.string().optional(),
  lrNumber: z.string().optional(),
  challanRef: z.string().optional(),
  purchaseAccountId: z.string().uuid(),
  inputGstAccountId: z.string().uuid(),
  payableAccountId: z.string().uuid(),
  stockAccountId: z.string().uuid(),
  skipStockMovement: z.boolean().optional(),
  lines: z.array(lineSchema).min(1),
})

const listPurchasesInputSchema = z.object({
  companyId: z.string().uuid(),
  includeLines: z.boolean().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  partyId: z.string().uuid().optional(),
  paymentStatus: z.enum(['Paid', 'Part paid', 'Pending']).optional(),
  search: z.string().optional(),
  limit: z.number().int().min(1).max(500).optional(),
  cursor: z.string().optional(),
})

const getPurchaseBillInputSchema = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid(),
})

export const createPurchasesRouter = (
  bills: PurchaseBillRepository,
  transaction: PostingTransaction,
  ledgers: LedgerAccountRepository,
) =>
  ({
    list: capabilityProcedure('view')
      .input(listPurchasesInputSchema)
      .query(({ input }) => {
        return bills.listByCompanyId(input.companyId, {
          includeLines: input.includeLines ?? false,
          startDate: input.startDate,
          endDate: input.endDate,
          partyId: input.partyId,
          paymentStatus: input.paymentStatus,
          search: input.search,
          limit: input.limit,
          cursor: input.cursor,
        })
      }),
    getById: capabilityProcedure('view')
      .input(getPurchaseBillInputSchema)
      .query(async ({ input }) => {
        const bill = await bills.findById(input.id)
        if (!bill || bill.companyId !== input.companyId) {
          throw new TRPCError({ code: 'NOT_FOUND' })
        }
        return bill
      }),
    itemPrices: capabilityProcedure('view')
      .input(itemPricesInputSchema)
      .query(({ input }) =>
        loadItemPrices(
          async (companyId, query) =>
            (await bills.listItemPrices?.(companyId, query)) ?? [],
          input.companyId,
          input,
        ),
      ),
    postBill: capabilityProcedure('post_purchase')
      .input(postPurchaseBillInputSchema)
      .mutation(async ({ ctx, input }) => {
        if (input.reverseCharge && input.taxMode === 'inclusive') {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message:
              'Enter reverse charge bills with prices before GST; the supplier does not charge GST on them.',
          })
        }
        // Created on first use; harmless if the posting below then fails.
        const reverseChargeAccountId = input.reverseCharge
          ? (
              await ensureSystemLedger(
                ledgers,
                input.companyId,
                'rcm_gst_payable',
              )
            ).id
          : undefined

        return transaction(async (tx) => {
          const bill = await postPurchaseBill(tx, {
            ...input,
            reverseChargeAccountId,
          })
          const stockInQuantity = bill.lines
            .reduce((sum, line) => sum + Number(line.quantity), 0)
            .toFixed(0)

          await recordPurchaseSummary(tx.dashboard, {
            companyId: bill.companyId,
            summaryDate: bill.billDate,
            purchaseAmount: bill.totalAmount,
            payableAmount: bill.outstandingAmount,
            stockInQuantity,
          })
          await recordDocumentEvent(tx.audit, {
            companyId: bill.companyId,
            actorUserId: ctx.userId,
            action: 'purchase_bill.posted',
            entityType: 'purchase_bill',
            entityId: bill.id,
            documentNumber: bill.supplierBillNumber,
            amount: bill.totalAmount,
          })

          return bill
        })
      }),
  }) satisfies TRPCRouterRecord
