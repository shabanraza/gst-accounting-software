import { TRPCError } from '@trpc/server'
import { z } from 'zod'

import { buildVoucherHistory } from '#/features/documents/voucher-history.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { PaymentVoucherRepository } from '#/features/payments/payment-voucher-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import type { CreditDebitNoteRepository } from '#/features/returns/credit-debit-note-service.ts'
import type { SalesInvoiceRepository } from '#/features/sales/sales-invoice-service.ts'

export type VoucherHistoryRouterDeps = {
  invoices: Pick<SalesInvoiceRepository, 'findById'>
  bills: Pick<PurchaseBillRepository, 'findById'>
  vouchers: Pick<PaymentVoucherRepository, 'listByCompanyId'>
  notes: Pick<CreditDebitNoteRepository, 'listByReference'>
}

export const createVoucherHistoryRouter = ({
  invoices,
  bills,
  vouchers,
  notes,
}: VoucherHistoryRouterDeps) =>
  ({
    get: capabilityProcedure('view')
      .input(
        z.object({
          companyId: z.string().uuid(),
          kind: z.enum(['sales', 'purchase']),
          id: z.string().uuid(),
        }),
      )
      .query(async ({ input: { companyId, kind, id } }) => {
        const invoice = kind === 'sales' ? await invoices.findById(id) : null
        const bill = kind === 'purchase' ? await bills.findById(id) : null
        const document = invoice ?? bill
        if (!document || document.companyId !== companyId) {
          throw new TRPCError({ code: 'NOT_FOUND' })
        }
        const [payments, returned] = await Promise.all([
          vouchers.listByCompanyId(companyId, {
            partyId: invoice?.customerId ?? bill?.supplierId,
          }),
          notes.listByReference(companyId, id),
        ])
        return buildVoucherHistory(
          {
            id,
            date: invoice?.invoiceDate ?? bill?.billDate ?? '',
            totalAmount: document.totalAmount,
            createdAt: document.createdAt,
            paidInCash: invoice?.paymentMode === 'cash',
          },
          payments,
          returned,
        )
      }),
  }) satisfies TRPCRouterRecord
