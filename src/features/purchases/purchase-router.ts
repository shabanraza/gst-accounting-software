import { withItemUnitFactors } from '#/features/inventory/line-unit-trust.ts'
import { baseQuantity } from '#/features/inventory/unit-conversion.ts'
import { z } from 'zod'
import { imeisSchema } from '#/features/inventory/imei.ts'
import { amountSchema } from '#/lib/amount-schema.ts'

import {
  itemPricesInputSchema,
  loadItemPrices,
} from '#/features/accounting/item-price-history.ts'
import { ensureSystemLedger } from '#/features/accounting/chart-of-accounts.ts'
import {
  billPaymentSchema,
  postBillPayments,
} from '#/features/payments/bill-payments.ts'
import { recordDocumentEvent } from '#/features/audit/audit-service.ts'
import { recordPurchaseSummary } from '#/features/dashboard/dashboard-summary-service.ts'
import {
  postPurchaseBill,
  purchaseValue,
} from '#/features/purchases/purchase-bill-service.ts'
import {
  assertDraftUnused,
  consumeDraft,
} from '#/features/drafts/consume-draft.ts'
import {
  assertWithholdingAllowed,
  withholdingAccountId,
} from '#/features/tax-withholding/withholding-ledger.ts'
import {
  BillNotCancellableError,
  cancelPurchaseBill,
} from '#/features/purchases/purchase-bill-cancel-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'
import { TRPCError } from '@trpc/server'

import type { TRPCRouterRecord } from '@trpc/server'
import type { BillPaymentDependencies } from '#/features/payments/bill-payments.ts'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { GrnRecord } from '#/features/purchases/grn-service.ts'
import type {
  PostingRepositories,
  PostingTransaction,
} from '#/features/accounting/posting-transaction.ts'
import type {
  PostPurchaseBillInput,
  PurchaseBillRecord,
  PurchaseBillRepository,
} from '#/features/purchases/purchase-bill-service.ts'

const lineSchema = z.object({
  itemId: z.string().uuid(),
  description: z.string().min(1),
  quantity: z.string().min(1),
  unit: z.string().min(1),
  unitFactor: z
    .string()
    .regex(/^\d{1,9}(\.\d{1,6})?$/)
    .optional(),
  rate: z.string().min(1),
  gstRate: z.string().min(1),
  discountPercent: z.string().optional(),
  godownName: z.string().nullable().optional(),
  imeis: imeisSchema,
  batchNo: z.string().trim().max(40).optional(),
  expiryDate: z
    .string()
    .regex(/^(\d{4}-\d{2}-\d{2})?$/)
    .optional(),
  note: z.string().max(500).optional(),
  freeQuantity: z.string().max(20).optional(),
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
  /** Set when editing: this bill is cancelled and the new one replaces it. */
  replacesBillId: z.string().uuid().optional(),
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
  tdsRate: z.string().max(10).optional(),
  /** The draft this bill was finished from, deleted with the posting. */
  draftId: z.string().uuid().optional(),
  /** Money paid to the supplier as the bill is saved. */
  payments: z.array(billPaymentSchema).max(10).optional(),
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
  dueBefore: z.string().optional(),
  includeCancelled: z.boolean().optional(),
  search: z.string().optional(),
  limit: z.number().int().min(1).max(500).optional(),
  cursor: z.string().optional(),
})

const getPurchaseBillInputSchema = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid(),
})

function recordBillEvent(
  tx: PostingRepositories,
  bill: PurchaseBillRecord,
  event: 'posted' | 'cancelled',
  actorUserId: string,
) {
  return recordDocumentEvent(tx.audit, {
    companyId: bill.companyId,
    actorUserId,
    action: `purchase_bill.${event}`,
    entityType: 'purchase_bill',
    entityId: bill.id,
    documentNumber: bill.supplierBillNumber,
    amount: bill.totalAmount,
  })
}

async function postBillWithEffects(
  tx: PostingRepositories,
  input: PostPurchaseBillInput,
  actorUserId: string,
) {
  const bill = await postPurchaseBill(tx, input)
  await recordPurchaseSummary(tx.dashboard, {
    companyId: bill.companyId,
    summaryDate: bill.billDate,
    purchaseAmount: purchaseValue(bill),
    payableAmount: bill.outstandingAmount,
    stockInQuantity: bill.lines
      .reduce((sum, line) => sum + Number(baseQuantity(line)), 0)
      .toFixed(0),
  })
  await recordBillEvent(tx, bill, 'posted', actorUserId)
  return bill
}

export const createPurchasesRouter = (
  bills: PurchaseBillRepository,
  transaction: PostingTransaction,
  ledgers: LedgerAccountRepository,
  grns?: {
    listByCompanyId: (
      companyId: string,
    ) => Promise<Array<Pick<GrnRecord, 'grnNumber' | 'convertedToBillId'>>>
  },
  /** Moves a replaced bill's files onto the new bill. */
  onReplaced?: (
    companyId: string,
    oldBillId: string,
    newBillId: string,
  ) => Promise<void>,
  financialYears?: BillPaymentDependencies['financialYears'],
) => {
  /** The accounts a cancellation posts to, once nothing outside blocks it. */
  async function prepareCancellation(companyId: string, billId: string) {
    const receipt = (await grns?.listByCompanyId(companyId))?.find(
      (grn) => grn.convertedToBillId === billId,
    )
    if (receipt) {
      throw new BillNotCancellableError(
        `This bill was made from goods receipt ${receipt.grnNumber}. Record a purchase return instead.`,
      )
    }
    return {
      companyId,
      billId,
      purchaseAccountId: (
        await ensureSystemLedger(ledgers, companyId, 'purchase')
      ).id,
      stockAccountId: (
        await ensureSystemLedger(ledgers, companyId, 'stock_in_hand')
      ).id,
    }
  }

  return {
    list: capabilityProcedure('view')
      .input(listPurchasesInputSchema)
      .query(({ input }) => {
        return bills.listByCompanyId(input.companyId, {
          includeLines: input.includeLines ?? false,
          startDate: input.startDate,
          endDate: input.endDate,
          partyId: input.partyId,
          paymentStatus: input.paymentStatus,
          dueBefore: input.dueBefore,
          includeCancelled: input.includeCancelled,
          search: input.search,
          limit: input.limit,
          cursor: input.cursor,
        })
      }),
    /** Totals above the list: every live document the filter matches. */
    summary: capabilityProcedure('view')
      .input(listPurchasesInputSchema.extend({ asOf: z.string().date() }))
      .query(({ input: { companyId, ...options } }) => {
        if (!bills.summarizeByCompanyId) {
          throw new TRPCError({ code: 'NOT_IMPLEMENTED' })
        }
        return bills.summarizeByCompanyId(companyId, options)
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

        const posting = { ...input, reverseChargeAccountId }
        const postAndPay = async (tx: PostingRepositories) => {
          await assertDraftUnused(tx, input.companyId, input.draftId)
          const found = input.replacesBillId
            ? await tx.bills.findById(input.replacesBillId)
            : null
          const replaced = found?.companyId === input.companyId ? found : null
          // A form that leaves the rate out keeps what the bill had.
          const tdsRate = input.tdsRate ?? replaced?.tdsRate
          await assertWithholdingAllowed(
            tx.settings,
            input.companyId,
            tdsRate,
            replaced?.tdsRate,
          )
          const bill = await postBillWithEffects(
            tx,
            {
              ...posting,
              replacesBillId: replaced?.id,
              lines: await withItemUnitFactors(
                tx.items,
                posting.lines,
                replaced?.lines,
              ),
              tdsRate,
              tdsAccountId: await withholdingAccountId(
                tx.ledgers,
                input.companyId,
                'tds_payable',
                tdsRate,
              ),
            },
            ctx.userId,
          )
          await consumeDraft(tx, input.companyId, input.draftId, 'purchase')
          if (!input.payments?.length) return bill
          if (!financialYears) {
            throw new TRPCError({
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Payments cannot be taken here',
            })
          }
          await postBillPayments(
            tx,
            { ledgers, financialYears },
            {
              companyId: input.companyId,
              kind: 'payment',
              partyId: input.supplierId,
              date: input.billDate,
              documentId: bill.id,
              totalAmount: bill.totalAmount,
              payments: input.payments,
              actorUserId: ctx.userId,
            },
          )
          return (await tx.bills.findById(bill.id)) ?? bill
        }
        const { replacesBillId } = input
        if (!replacesBillId) {
          return transaction(postAndPay)
        }

        // Editing is cancel and reissue, in one transaction, so a failure
        // leaves the original bill as it was.
        const cancellation = await prepareCancellation(
          input.companyId,
          replacesBillId,
        )
        const saved = await transaction(async (tx) => {
          const { cancelled, replacement } = await cancelPurchaseBill(
            tx,
            cancellation,
            () => postAndPay(tx),
          )
          await recordBillEvent(tx, cancelled, 'cancelled', ctx.userId)
          return replacement as PurchaseBillRecord
        })
        await onReplaced?.(input.companyId, replacesBillId, saved.id)
        return saved
      }),
    cancelBill: capabilityProcedure('post_purchase')
      .input(getPurchaseBillInputSchema)
      .mutation(async ({ ctx, input }) => {
        const cancellation = await prepareCancellation(
          input.companyId,
          input.id,
        )
        return transaction(async (tx) => {
          const { cancelled } = await cancelPurchaseBill(tx, cancellation)
          await recordBillEvent(tx, cancelled, 'cancelled', ctx.userId)
          return cancelled
        })
      }),
  } satisfies TRPCRouterRecord
}
