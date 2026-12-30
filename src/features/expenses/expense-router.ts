import { z } from 'zod'

import {
  createGroupLedger,
  isCashOrBankLedger,
} from '#/features/accounting/chart-of-accounts.ts'
import {
  recordDocumentEvent,
  recordMasterEvent,
} from '#/features/audit/audit-service.ts'
import { allocateEntryNumber } from '#/features/banking/cash-bank-service.ts'
import {
  InvalidExpenseError,
  cancelExpense,
  listExpensesByCompany,
  postExpense,
} from '#/features/expenses/expense-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { PostingTransaction } from '#/features/accounting/posting-transaction.ts'
import type { FinancialYearRepository } from '#/features/companies/financial-year-service.ts'
import type { ExpenseRepository } from '#/features/expenses/expense-service.ts'

const companyIdSchema = z.object({
  companyId: z.string().uuid(),
})

const postExpenseInputSchema = z.object({
  companyId: z.string().uuid(),
  expenseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  narration: z.string().max(500),
  amount: z.string().min(1),
  expenseAccountId: z.string().uuid(),
  paymentAccountId: z.string().uuid(),
  gstRate: z.string().optional(),
  supplierName: z.string().optional(),
  supplierGstin: z.string().optional(),
  billNumber: z.string().optional(),
  claimItc: z.boolean().optional(),
  companyStateCode: z.string().length(2).optional(),
  items: z
    .array(
      z.object({
        name: z.string().trim().max(120),
        quantity: z.string().trim().max(20),
        rate: z.string().trim().max(20),
      }),
    )
    .max(100)
    .optional(),
})

export const createExpensesRouter = (deps: {
  transaction: PostingTransaction
  expenses: ExpenseRepository
  ledgers: LedgerAccountRepository
  financialYears?: FinancialYearRepository
}) =>
  ({
    list: capabilityProcedure('view')
      .input(
        companyIdSchema.extend({ includeCancelled: z.boolean().optional() }),
      )
      .query(({ input }) => {
        return listExpensesByCompany(deps.expenses, input.companyId, {
          includeCancelled: input.includeCancelled,
        })
      }),
    addCategory: capabilityProcedure('post_voucher')
      .input(companyIdSchema.extend({ name: z.string().trim().min(1).max(80) }))
      .mutation(({ ctx, input }) =>
        deps.transaction(async (tx) => {
          const category = await createGroupLedger(tx.ledgers ?? deps.ledgers, {
            companyId: input.companyId,
            group: 'expense',
            name: input.name,
          })
          await recordMasterEvent(tx.audit, {
            companyId: input.companyId,
            actorUserId: ctx.userId,
            action: 'expense_category.created',
            entityType: 'ledger_account',
            entityId: category.id,
            label: category.name,
          })
          return category
        }),
      ),
    post: capabilityProcedure('post_voucher')
      .input(postExpenseInputSchema)
      .mutation(async ({ ctx, input }) => {
        const accounts = await deps.ledgers.listByCompanyId(input.companyId)
        const category = accounts.find(
          (account) => account.id === input.expenseAccountId,
        )
        if (category?.accountType !== 'expense') {
          throw new InvalidExpenseError('Choose an expense category')
        }
        const paidFrom = accounts.find(
          (account) => account.id === input.paymentAccountId,
        )
        if (!paidFrom || !isCashOrBankLedger(paidFrom)) {
          throw new InvalidExpenseError(
            'Choose cash or one of your bank accounts',
          )
        }
        const inputGstAccountId = input.claimItc
          ? accounts.find((account) => account.systemKey === 'input_gst')?.id
          : undefined
        // The expense, its ledger entry and the audit event save together.
        return deps.transaction(async (tx) => {
          const expense = await postExpense(tx.expenses, tx.posting, {
            ...input,
            narration: input.narration.trim() || category.name,
            inputGstAccountId,
            expenseNumber: deps.financialYears
              ? await allocateEntryNumber(
                  {
                    sequences: tx.sequences,
                    financialYears: deps.financialYears,
                  },
                  {
                    companyId: input.companyId,
                    date: input.expenseDate,
                    series: 'EXP',
                  },
                )
              : '',
          })
          await recordDocumentEvent(tx.audit, {
            companyId: expense.companyId,
            actorUserId: ctx.userId,
            action: 'expense.posted',
            entityType: 'expense',
            entityId: expense.id,
            documentNumber: expense.narration,
            amount: expense.amount,
          })
          return expense
        })
      }),
    cancel: capabilityProcedure('post_voucher')
      .input(companyIdSchema.extend({ id: z.string().uuid() }))
      .mutation(({ ctx, input }) =>
        deps.transaction(async (tx) => {
          const expense = await cancelExpense(tx.expenses, tx.posting, {
            companyId: input.companyId,
            expenseId: input.id,
          })
          await recordDocumentEvent(tx.audit, {
            companyId: expense.companyId,
            actorUserId: ctx.userId,
            action: 'expense.cancelled',
            entityType: 'expense',
            entityId: expense.id,
            documentNumber: expense.expenseNumber || expense.narration,
            amount: expense.amount,
          })
          return expense
        }),
      ),
  }) satisfies TRPCRouterRecord
