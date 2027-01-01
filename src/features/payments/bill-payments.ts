import { TRPCError } from '@trpc/server'
import { z } from 'zod'

import { recordDocumentEvent } from '#/features/audit/audit-service.ts'
import { postPaymentVoucher } from '#/features/payments/payment-voucher-service.ts'
import {
  SALE_PAYMENT_MODES,
  resolveSalePayments,
} from '#/features/sales/sale-payments.ts'

import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { PostingRepositories } from '#/features/accounting/posting-transaction.ts'
import type { FinancialYearRepository } from '#/features/companies/financial-year-service.ts'
import type { SalePaymentRecord } from '#/features/sales/sale-payments.ts'

export const billPaymentSchema = z.object({
  mode: z.enum(SALE_PAYMENT_MODES),
  amount: z
    .string()
    .trim()
    .regex(/^\d+(\.\d{1,2})?$/, 'Enter a valid amount'),
  reference: z.string().trim().max(80).optional(),
  accountId: z.string().uuid().optional(),
})

export type BillPaymentDependencies = {
  ledgers: LedgerAccountRepository
  financialYears: Pick<FinancialYearRepository, 'listByCompanyId'>
}

/**
 * Posts one voucher for each payment made with a bill, adjusted against it: a
 * receipt for a sale, a payment for a purchase.
 */
export async function postBillPayments(
  tx: PostingRepositories,
  dependencies: BillPaymentDependencies,
  bill: {
    companyId: string
    kind: 'receipt' | 'payment'
    partyId: string
    date: string
    documentId: string
    totalAmount: string
    payments: ReadonlyArray<z.infer<typeof billPaymentSchema>>
    cashAccountId?: string
    actorUserId: string
  },
): Promise<Array<SalePaymentRecord>> {
  const { applied } = resolveSalePayments(bill.totalAmount, bill.payments)
  if (applied.length === 0) return []

  // The same two lists serve every payment on the bill.
  const [accounts, years] = await Promise.all([
    dependencies.ledgers.listByCompanyId(bill.companyId),
    dependencies.financialYears.listByCompanyId(bill.companyId),
  ])
  const deps = {
    ...tx,
    ledgers: {
      listByCompanyId: async () => accounts,
      createMany: dependencies.ledgers.createMany.bind(dependencies.ledgers),
      rename: dependencies.ledgers.rename.bind(dependencies.ledgers),
    },
    financialYears: { listByCompanyId: async () => years },
  }
  const system = (key: string) =>
    accounts.find((row) => row.systemKey === key)?.id
  const records: Array<SalePaymentRecord> = []
  for (const payment of applied) {
    const accountId =
      payment.accountId ??
      (payment.mode === 'cash'
        ? (bill.cashAccountId ?? system('cash'))
        : system('bank'))
    if (!accountId) {
      throw new TRPCError({
        code: 'BAD_REQUEST',
        message: 'Bank ledger is missing',
      })
    }
    const voucher = await postPaymentVoucher(deps, {
      companyId: bill.companyId,
      kind: bill.kind,
      partyId: bill.partyId,
      voucherDate: bill.date,
      mode: payment.mode,
      cashBankAccountId: accountId,
      reference: payment.reference,
      amount: payment.amount,
      allocations: [{ documentId: bill.documentId, amount: payment.amount }],
    })
    await recordDocumentEvent(tx.audit, {
      companyId: bill.companyId,
      actorUserId: bill.actorUserId,
      action: `${bill.kind}.posted`,
      entityType: bill.kind,
      entityId: voucher.id,
      documentNumber: voucher.voucherNumber,
      amount: voucher.amount,
    })
    records.push({
      ...payment,
      accountId,
      voucherId: voucher.id,
      voucherNumber: voucher.voucherNumber,
    })
  }
  return records
}
