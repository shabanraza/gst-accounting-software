import { withItemUnitFactors } from '#/features/inventory/line-unit-trust.ts'
import { baseQuantity } from '#/features/inventory/unit-conversion.ts'
import { z } from 'zod'
import {
  itemPricesInputSchema,
  loadItemPrices,
} from '#/features/accounting/item-price-history.ts'
import { imeisSchema } from '#/features/inventory/imei.ts'
import { amountSchema } from '#/lib/amount-schema.ts'
import {
  billPaymentSchema,
  postBillPayments,
} from '#/features/payments/bill-payments.ts'
import { activeSalePayments } from '#/features/sales/sale-payments.ts'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { FinancialYearRepository } from '#/features/companies/financial-year-service.ts'

import {
  assertDraftUnused,
  consumeDraft,
} from '#/features/drafts/consume-draft.ts'
import {
  assertWithholdingAllowed,
  withholdingAccountId,
} from '#/features/tax-withholding/withholding-ledger.ts'
import { recordDocumentEvent } from '#/features/audit/audit-service.ts'
import { recordSalesSummary } from '#/features/dashboard/dashboard-summary-service.ts'
import {
  assertInvoiceEditable,
  cancelSalesInvoice,
  postSalesInvoice,
  saleValue,
} from '#/features/sales/sales-invoice-service.ts'
import {
  InvalidInvoiceNumberError,
  parseInvoiceNumber,
  parseSeries,
} from '#/features/sales/invoice-number.ts'
import { salesSeriesOptions } from '#/features/app-shell/data/india-masters.ts'
import { nextDocumentNumber } from '#/features/documents/document-sequence-service.ts'
import {
  ShareSecretMissingError,
  shareTokenExpiry,
  signShareToken,
  verifyShareToken,
} from '#/features/documents/invoice-share-token.ts'
import {
  toPrintCompany,
  toPrintParty,
} from '#/features/documents/voucher-print-mappers.ts'
import { hashClientIp } from '#/features/marketing/submission-guards.ts'
import { buildInvoicePrintDocument } from '#/features/sales/invoice-print-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'
import { publicProcedure } from '#/integrations/trpc/init.ts'
import { sendInvoiceEmail } from '#/lib/email.ts'

import { TRPCError } from '@trpc/server'

import type { EWayBillRepository } from '#/features/eway-bill/eway-bill-service.ts'
import type { TRPCRouterRecord } from '@trpc/server'
import type {
  PostingRepositories,
  PostingTransaction,
} from '#/features/accounting/posting-transaction.ts'
import type { CompanyRepository } from '#/features/companies/company-service.ts'
import type { VoucherPrintDocument } from '#/features/documents/voucher-print-types.ts'
import type {
  ItemRecord,
  ItemRepository,
} from '#/features/inventory/item-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type {
  PostSalesInvoiceInput,
  SalesInvoiceRecord,
  SalesInvoiceRepository,
} from '#/features/sales/sales-invoice-service.ts'

/** What the public invoice link needs beyond the invoice repository. */
export type InvoiceSharingDependencies = {
  companies: Pick<CompanyRepository, 'listByIds'>
  parties: Pick<PartyRepository, 'findById'>
  items: Pick<ItemRepository, 'findById'>
  /** HMAC key for share tokens (`INVOICE_LINK_SECRET`). */
  getSecret: () => string | undefined
  /** Per-client brake on the unauthenticated read. */
  rateLimiter: { take: (key: string) => boolean }
}

export type PublicInvoiceResult =
  { status: 'active'; document: VoucherPrintDocument } | { status: 'cancelled' }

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
  batchNo: z.string().max(40).optional(),
  note: z.string().max(500).optional(),
  freeQuantity: z.string().max(20).optional(),
})

const optionalStateCodeSchema = z.preprocess(
  (value) =>
    typeof value === 'string' && value.trim() === '' ? undefined : value,
  z.string().length(2).optional(),
)

const postSalesInvoiceInputSchema = z.object({
  companyId: z.string().uuid(),
  companyStateCode: z.string().length(2),
  companyGstin: z.string().nullable().optional(),
  companyAddressLine1: z.string().optional(),
  companyAddressLine2: z.string().optional(),
  companyCity: z.string().optional(),
  companyPincode: z.string().optional(),
  customerId: z.string().uuid(),
  customerStateCode: z.string().trim().length(2),
  placeOfSupply: optionalStateCodeSchema,
  reverseCharge: z.boolean().optional(),
  invoiceNumber: z.string().min(1).optional(),
  replacesInvoiceId: z.string().uuid().optional(),
  financialYearId: z.string().uuid().optional(),
  series: z.string().min(1).optional(),
  invoiceDate: z.string().min(1),
  paymentMode: z.enum(['credit', 'cash']),
  payments: z.array(billPaymentSchema).max(10).optional(),
  taxMode: z.enum(['exclusive', 'inclusive']).optional(),
  narration: z.string().optional(),
  freight: amountSchema,
  packing: amountSchema,
  roundOff: amountSchema,
  billDiscount: amountSchema,
  tcsRate: z.string().max(10).optional(),
  salesperson: z.string().max(80).optional(),
  /** The draft this sale was finished from, deleted with the posting. */
  draftId: z.string().uuid().optional(),
  godownName: z.string().nullable().optional(),
  dueDate: z.string().optional(),
  poReference: z.string().optional(),
  transportMode: z.string().optional(),
  vehicleNo: z.string().optional(),
  lrNumber: z.string().optional(),
  challanRef: z.string().optional(),
  terms: z.string().max(2000).optional(),
  partyPhone: z.string().max(40).optional(),
  billingAddress: z.string().max(500).optional(),
  shippingAddress: z.string().max(500).optional(),
  salesAccountId: z.string().uuid(),
  outputGstAccountId: z.string().uuid(),
  receivableAccountId: z.string().uuid(),
  cashAccountId: z.string().uuid(),
  cogsAccountId: z.string().uuid().optional(),
  stockAccountId: z.string().uuid().optional(),
  lines: z.array(lineSchema).min(1),
})

const listSalesInputSchema = z.object({
  companyId: z.string().uuid(),
  includeLines: z.boolean().optional(),
  startDate: z.string().optional(),
  endDate: z.string().optional(),
  partyId: z.string().uuid().optional(),
  paymentStatus: z.enum(['Paid', 'Part paid', 'Pending']).optional(),
  dueBefore: z.string().optional(),
  search: z.string().optional(),
  limit: z.number().int().min(1).max(500).optional(),
  cursor: z.string().optional(),
})

const getSalesInvoiceInputSchema = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid(),
})

const cancelSalesInvoiceInputSchema = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid(),
})

const emailInvoiceInputSchema = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid(),
  toEmail: z.string().email(),
  companyName: z.string().min(1),
  amount: z.string().min(1),
})

const shareLinkInputSchema = z.object({
  companyId: z.string().uuid(),
  id: z.string().uuid(),
})

const publicInvoiceInputSchema = z.object({
  token: z.string().max(128),
})

/** One answer for every bad link, so callers learn nothing about why. */
function linkNotFound() {
  return new TRPCError({
    code: 'NOT_FOUND',
    message: 'This invoice link is invalid or has expired.',
  })
}

function shareLinkPath(token: string) {
  return `/i/${token}`
}

/** Absolute origin for links sent by email; never taken from client input. */
function appOrigin(request: Request) {
  return (
    process.env.BETTER_AUTH_URL?.replace(/\/+$/, '') ||
    new URL(request.url).origin
  )
}

async function loadPublicInvoiceDocument(
  invoice: SalesInvoiceRecord,
  deps: InvoiceSharingDependencies,
): Promise<VoucherPrintDocument | null> {
  const companies = await deps.companies.listByIds([invoice.companyId])
  const company = companies.at(0)
  if (!company || company.id !== invoice.companyId) return null

  const customer = await deps.parties.findById(invoice.customerId)
  if (!customer || customer.companyId !== invoice.companyId) return null

  const itemIds = [...new Set(invoice.lines.map((line) => line.itemId))]
  const items = await Promise.all(
    itemIds.map((itemId) => deps.items.findById(itemId)),
  )
  const itemById = new Map<string, ItemRecord>()
  for (const item of items) {
    if (item && item.companyId === invoice.companyId) {
      itemById.set(item.id, item)
    }
  }

  return buildInvoicePrintDocument({
    invoice,
    company: toPrintCompany(company),
    customer: toPrintParty(customer),
    itemById,
  })
}

async function allocateInvoiceNumber(
  tx: PostingRepositories,
  input: { companyId: string; financialYearId?: string; series?: string },
) {
  if (!input.financialYearId || !input.series) {
    throw new TRPCError({
      code: 'BAD_REQUEST',
      message: 'invoiceNumber or financialYearId and series is required',
    })
  }
  let series: string
  try {
    series = parseSeries(input.series)
  } catch (error) {
    if (error instanceof InvalidInvoiceNumberError) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: error.message })
    }
    throw error
  }
  // A number the user typed by hand may sit in the auto series; skip it.
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const candidate = await nextDocumentNumber(tx.sequences, {
      companyId: input.companyId,
      financialYearId: input.financialYearId,
      voucherType: 'sales',
      series,
      padLength: 4,
    })
    const taken = await tx.invoices.findByNumber?.(input.companyId, candidate)
    if (!taken) {
      return candidate
    }
  }
  throw new TRPCError({
    code: 'CONFLICT',
    message: 'Could not find a free invoice number in this series.',
  })
}

/** Checks a number typed by the user: valid for GST and not used yet. */
async function resolveTypedInvoiceNumber(
  tx: PostingRepositories,
  companyId: string,
  raw: string,
) {
  let invoiceNumber: string
  try {
    invoiceNumber = parseInvoiceNumber(raw)
  } catch (error) {
    if (error instanceof InvalidInvoiceNumberError) {
      throw new TRPCError({ code: 'BAD_REQUEST', message: error.message })
    }
    throw error
  }
  const existing = await tx.invoices.findByNumber?.(companyId, invoiceNumber)
  if (existing) {
    throw new TRPCError({
      code: 'CONFLICT',
      message: `Invoice number ${invoiceNumber} is already used.`,
    })
  }
  return invoiceNumber
}

export type PostSalesInvoiceRequest = Omit<
  PostSalesInvoiceInput,
  'invoiceNumber'
> & {
  invoiceNumber?: string
  financialYearId?: string
  series?: string
}

/** What posting a receipt with the invoice needs beyond the transaction. */
export type SaleReceiptDependencies = {
  ledgers: LedgerAccountRepository
  financialYears: Pick<FinancialYearRepository, 'listByCompanyId'>
}

/**
 * Posts one receipt for each payment taken with the invoice, adjusted against
 * it, and keeps the list on the invoice.
 */
async function postSaleReceipts(
  tx: PostingRepositories,
  receipts: SaleReceiptDependencies,
  invoice: SalesInvoiceRecord,
  input: PostSalesInvoiceRequest,
  actorUserId: string,
): Promise<SalesInvoiceRecord> {
  if (invoice.paymentMode === 'cash') return invoice
  const payments = await postBillPayments(tx, receipts, {
    companyId: invoice.companyId,
    kind: 'receipt',
    partyId: invoice.customerId,
    date: invoice.invoiceDate,
    documentId: invoice.id,
    totalAmount: invoice.totalAmount,
    payments: input.payments ?? [],
    cashAccountId: input.cashAccountId,
    actorUserId,
  })
  if (payments.length === 0) return invoice
  const settled = (await tx.invoices.findById(invoice.id)) ?? invoice
  return tx.invoices.save({ ...settled, payments })
}

/**
 * Numbers and posts a sales invoice with its dashboard summary and audit
 * event. Call it inside a posting transaction.
 */
export async function postSalesInvoiceWithEffects(
  tx: PostingRepositories,
  input: PostSalesInvoiceRequest,
  actorUserId: string,
  receipts?: SaleReceiptDependencies,
) {
  const invoiceNumber = input.invoiceNumber
    ? await resolveTypedInvoiceNumber(tx, input.companyId, input.invoiceNumber)
    : await allocateInvoiceNumber(tx, input)
  const posted = await postSalesInvoice(tx, {
    ...input,
    invoiceNumber,
    tcsAccountId: await withholdingAccountId(
      tx.ledgers,
      input.companyId,
      'tcs_payable',
      input.tcsRate,
    ),
  })
  if (input.payments?.length && !receipts) {
    throw new Error('Receipt dependencies are needed to take a payment')
  }
  const invoice = receipts
    ? await postSaleReceipts(tx, receipts, posted, input, actorUserId)
    : posted
  const stockOutQuantity = invoice.lines
    .reduce((sum, line) => sum + Number(baseQuantity(line)), 0)
    .toFixed(0)

  await recordSalesSummary(tx.dashboard, {
    companyId: invoice.companyId,
    summaryDate: invoice.invoiceDate,
    salesAmount: saleValue(invoice),
    receivableAmount: invoice.outstandingAmount,
    stockOutQuantity,
  })
  await recordDocumentEvent(tx.audit, {
    companyId: invoice.companyId,
    actorUserId,
    action: 'sales_invoice.posted',
    entityType: 'sales_invoice',
    entityId: invoice.id,
    documentNumber: invoice.invoiceNumber,
    amount: invoice.totalAmount,
  })

  return invoice
}

async function cancelSalesInvoiceWithAudit(
  tx: PostingRepositories,
  input: { companyId: string; invoiceId: string },
  actorUserId: string,
) {
  const before = await tx.invoices.findById(input.invoiceId)
  const receipts = activeSalePayments(before?.payments)
  const invoice = await cancelSalesInvoice(tx, input)
  for (const receipt of receipts) {
    await recordDocumentEvent(tx.audit, {
      companyId: invoice.companyId,
      actorUserId,
      action: 'receipt.cancelled',
      entityType: 'receipt',
      entityId: receipt.voucherId,
      documentNumber: receipt.voucherNumber,
      amount: receipt.amount,
    })
  }
  await recordDocumentEvent(tx.audit, {
    companyId: invoice.companyId,
    actorUserId,
    action: 'sales_invoice.cancelled',
    entityType: 'sales_invoice',
    entityId: invoice.id,
    documentNumber: invoice.invoiceNumber,
    amount: invoice.totalAmount,
  })
  return invoice
}

export const createSalesRouter = (
  invoices: SalesInvoiceRepository,
  transaction: PostingTransaction,
  sharing: InvoiceSharingDependencies,
  eWayBills?: Pick<EWayBillRepository, 'findBySource'>,
  receipts?: SaleReceiptDependencies,
  /** Moves a replaced invoice's files onto the new invoice. */
  onReplaced?: (
    companyId: string,
    oldInvoiceId: string,
    newInvoiceId: string,
  ) => Promise<void>,
) => {
  async function issueShareToken(invoice: SalesInvoiceRecord) {
    return signShareToken(
      {
        companyId: invoice.companyId,
        invoiceId: invoice.id,
        expiresAt: shareTokenExpiry(),
      },
      sharing.getSecret(),
    )
  }

  return {
    list: capabilityProcedure('view')
      .input(listSalesInputSchema)
      .query(({ input }) => {
        return invoices.listByCompanyId(input.companyId, {
          includeLines: input.includeLines ?? false,
          startDate: input.startDate,
          endDate: input.endDate,
          partyId: input.partyId,
          paymentStatus: input.paymentStatus,
          dueBefore: input.dueBefore,
          search: input.search,
          limit: input.limit,
          cursor: input.cursor,
        })
      }),
    /** Totals above the list: every live document the filter matches. */
    summary: capabilityProcedure('view')
      .input(listSalesInputSchema.extend({ asOf: z.string().date() }))
      .query(({ input: { companyId, ...options } }) => {
        if (!invoices.summarizeByCompanyId) {
          throw new TRPCError({ code: 'NOT_IMPLEMENTED' })
        }
        return invoices.summarizeByCompanyId(companyId, options)
      }),
    getById: capabilityProcedure('view')
      .input(getSalesInvoiceInputSchema)
      .query(async ({ input }) => {
        const invoice = await invoices.findById(input.id)
        if (!invoice || invoice.companyId !== input.companyId) {
          throw new TRPCError({ code: 'NOT_FOUND' })
        }
        return invoice
      }),
    itemPrices: capabilityProcedure('view')
      .input(itemPricesInputSchema)
      .query(({ input }) =>
        loadItemPrices(
          async (companyId, query) =>
            (await invoices.listItemPrices?.(companyId, query)) ?? [],
          input.companyId,
          input,
        ),
      ),
    listSalespersons: capabilityProcedure('view')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(
        async ({ input }) =>
          (await invoices.listSalespersons?.(input.companyId)) ?? [],
      ),
    listSeries: capabilityProcedure('view')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(({ input }) =>
        transaction(async (tx) => {
          const used =
            (await tx.sequences.listSeries?.(input.companyId, 'sales')) ?? []
          return [...new Set([...salesSeriesOptions, ...used])]
        }),
      ),
    postInvoice: capabilityProcedure('post_sales')
      .input(postSalesInvoiceInputSchema)
      .mutation(async ({ ctx, input }) => {
        const saved = await transaction(async (tx) => {
          // Editing is cancel and reissue, in one transaction, so a failure
          // leaves the original invoice as it was.
          let payments = input.payments
          await assertDraftUnused(tx, input.companyId, input.draftId)
          const found = input.replacesInvoiceId
            ? await tx.invoices.findById(input.replacesInvoiceId)
            : null
          const replaced = found?.companyId === input.companyId ? found : null
          // A form that leaves these out keeps what the invoice had.
          const tcsRate = input.tcsRate ?? replaced?.tcsRate
          const salesperson = input.salesperson ?? replaced?.salesperson
          await assertWithholdingAllowed(
            tx.settings,
            input.companyId,
            tcsRate,
            replaced?.tcsRate,
          )
          if (input.replacesInvoiceId) {
            // A form that knows nothing of payments must not lose the money.
            if (!payments && input.paymentMode === 'credit') {
              const kept = replaced ? activeSalePayments(replaced.payments) : []
              if (kept.length > 0) {
                payments = kept.map((payment) => ({
                  mode: payment.mode,
                  amount: payment.amount,
                  reference: payment.reference,
                  accountId: payment.accountId,
                }))
              }
            }
            await assertInvoiceEditable(
              { ...tx, eWayBills },
              {
                companyId: input.companyId,
                invoiceId: input.replacesInvoiceId,
              },
            )
            await cancelSalesInvoiceWithAudit(
              tx,
              {
                companyId: input.companyId,
                invoiceId: input.replacesInvoiceId,
              },
              ctx.userId,
            )
          }
          const invoice = await postSalesInvoiceWithEffects(
            tx,
            {
              ...input,
              lines: await withItemUnitFactors(
                tx.items,
                input.lines,
                replaced?.lines,
              ),
              payments,
              tcsRate,
              salesperson,
              keptLines: replaced?.lines,
              keptTaxMode: replaced?.taxMode,
            },
            ctx.userId,
            receipts,
          )
          await consumeDraft(tx, input.companyId, input.draftId, 'sales')
          return invoice
        })
        if (input.replacesInvoiceId) {
          // The sale is saved: a failure here must not read as a failed save,
          // or it would be entered twice.
          try {
            await onReplaced?.(
              input.companyId,
              input.replacesInvoiceId,
              saved.id,
            )
          } catch (error) {
            console.error('[sales] attachments not moved', error)
          }
        }
        return saved
      }),
    cancelInvoice: capabilityProcedure('post_sales')
      .input(cancelSalesInvoiceInputSchema)
      .mutation(({ ctx, input }) =>
        transaction((tx) =>
          cancelSalesInvoiceWithAudit(
            tx,
            { companyId: input.companyId, invoiceId: input.id },
            ctx.userId,
          ),
        ),
      ),
    emailInvoice: capabilityProcedure('post_sales')
      .input(emailInvoiceInputSchema)
      .mutation(async ({ ctx, input }) => {
        const invoice = await invoices.findById(input.id)
        if (!invoice || invoice.companyId !== input.companyId) {
          throw new TRPCError({ code: 'NOT_FOUND' })
        }

        let url: string | undefined
        if (invoice.status !== 'cancelled') {
          try {
            url = `${appOrigin(ctx.request)}${shareLinkPath(await issueShareToken(invoice))}`
          } catch (error) {
            if (!(error instanceof ShareSecretMissingError)) throw error
            console.error(`[sales] ${error.message}; emailing without a link`)
          }
        }

        await sendInvoiceEmail({
          to: input.toEmail,
          companyName: input.companyName,
          invoiceNumber: invoice.invoiceNumber,
          invoiceDate: invoice.invoiceDate,
          amount: input.amount,
          url,
        })
        return { sent: true }
      }),
    shareLink: capabilityProcedure('view')
      .input(shareLinkInputSchema)
      .query(async ({ input }) => {
        const invoice = await invoices.findById(input.id)
        if (!invoice || invoice.companyId !== input.companyId) {
          throw new TRPCError({ code: 'NOT_FOUND' })
        }
        if (invoice.status === 'cancelled') {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'A cancelled invoice cannot be shared',
          })
        }
        try {
          return { path: shareLinkPath(await issueShareToken(invoice)) }
        } catch (error) {
          if (error instanceof ShareSecretMissingError) {
            console.error(`[sales] ${error.message}`)
            throw new TRPCError({
              code: 'INTERNAL_SERVER_ERROR',
              message: 'Invoice links are not available right now',
            })
          }
          throw error
        }
      }),
    /**
     * The one unauthenticated read in the app: the customer-facing invoice
     * behind `/i/<token>`. The signed token names exactly one invoice; nothing
     * but its print model leaves the server, and only while it is not
     * cancelled.
     */
    publicInvoice: publicProcedure
      .input(publicInvoiceInputSchema)
      .query(async ({ ctx, input }): Promise<PublicInvoiceResult> => {
        const clientKey = (await hashClientIp(ctx.request)) ?? 'unknown'
        if (!sharing.rateLimiter.take(clientKey)) {
          throw new TRPCError({
            code: 'TOO_MANY_REQUESTS',
            message: 'Too many requests. Try again in a minute.',
          })
        }

        const claims = await verifyShareToken(input.token, sharing.getSecret())
        if (!claims) throw linkNotFound()

        const invoice = await invoices.findById(claims.invoiceId)
        if (!invoice || invoice.companyId !== claims.companyId) {
          throw linkNotFound()
        }
        if (invoice.status === 'cancelled') return { status: 'cancelled' }

        const document = await loadPublicInvoiceDocument(invoice, sharing)
        if (!document) throw linkNotFound()
        return { status: 'active', document }
      }),
  } satisfies TRPCRouterRecord
}
