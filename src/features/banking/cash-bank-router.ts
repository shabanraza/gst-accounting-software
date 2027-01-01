import { z } from 'zod'

import { createGroupLedger } from '#/features/accounting/chart-of-accounts.ts'
import {
  recordDocumentEvent,
  recordMasterEvent,
} from '#/features/audit/audit-service.ts'
import { buildAccountTransactions } from '#/features/banking/account-transactions-service.ts'
import {
  adjustBalance,
  buildLoanStatement,
  cancelCashBankEntry,
  createLoan,
  listCashBankAccounts,
  listLoanAccounts,
  postAdditionalLoan,
  postLoanFee,
  postLoanRepayment,
  postOtherIncome,
  postTransfer,
  removeBankAccount,
  removeLoan,
  saveBankAccount,
  updateLoan,
} from '#/features/banking/cash-bank-service.ts'
import {
  listCompaniesByIds,
  updateCompanyProfile,
} from '#/features/companies/company-service.ts'
import { roleHasCapability } from '#/features/companies/membership-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type {
  PostingRepositories,
  PostingTransaction,
} from '#/features/accounting/posting-transaction.ts'
import type {
  CashBankDependencies,
  CashBankEntryRecord,
  CashBankRepository,
} from '#/features/banking/cash-bank-service.ts'
import type {
  CompanyRecord,
  CompanyRepository,
} from '#/features/companies/company-service.ts'
import type { FinancialYearRepository } from '#/features/companies/financial-year-service.ts'
import type { ExpenseRepository } from '#/features/expenses/expense-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type { PaymentVoucherRepository } from '#/features/payments/payment-voucher-service.ts'

const companyInput = z.object({ companyId: z.string().uuid() })
const dateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/)
  .refine((value) => !Number.isNaN(Date.parse(value)), 'Enter a valid date')
const amountSchema = z
  .string()
  .trim()
  .regex(/^\d{1,12}(\.\d{1,2})?$/, 'Enter a valid amount')
const optionalAmount = z.union([z.literal(''), amountSchema]).optional()
const noteSchema = z.string().trim().max(500).optional()
const textSchema = z.string().trim().max(200).optional()

const bankAccountInput = companyInput.extend({
  ledgerAccountId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(80),
  accountNumber: z.string().trim().max(30).optional(),
  ifsc: z.string().trim().max(11).optional(),
  upiId: z.string().trim().max(330).optional(),
  openingBalance: optionalAmount,
  overdrawn: z.boolean().optional(),
  openingDate: dateSchema,
  /** Leave out to keep what invoices print now. */
  printOnInvoice: z.boolean().optional(),
})

const loanDetailsShape = {
  name: z.string().trim().min(1).max(80),
  lender: textSchema,
  accountNumber: textSchema,
  description: noteSchema,
  interestRate: z.string().trim().max(6).optional(),
  termMonths: z.number().int().min(1).max(600).nullable().optional(),
}

const loanEntryInput = companyInput.extend({
  loanId: z.string().uuid(),
  accountId: z.string().uuid(),
  entryDate: dateSchema,
  narration: noteSchema,
})

export type CashBankRouterDependencies = {
  transaction: PostingTransaction
  cashBank: CashBankRepository
  ledgers: LedgerAccountRepository
  postings: LedgerPostingRepository
  financialYears: FinancialYearRepository
  companies: CompanyRepository
  vouchers: PaymentVoucherRepository
  expenses: ExpenseRepository
  parties: PartyRepository
}

type PrintableAccount = {
  name: string
  accountNumber: string
  ifsc: string
  upiId: string
}

/** Invoices print the company's bank details; is it this account? */
function isPrinted(
  company: CompanyRecord | undefined,
  account: PrintableAccount,
) {
  return Boolean(
    company &&
    (account.accountNumber
      ? company.bankAccountNumber === account.accountNumber
      : account.upiId && company.upiId === account.upiId),
  )
}

export const createCashBankRouter = (deps: CashBankRouterDependencies) => {
  const readDeps = { ...deps, posting: deps.postings }
  const withDeps = (tx: PostingRepositories): CashBankDependencies => ({
    cashBank: tx.cashBank ?? deps.cashBank,
    posting: tx.posting,
    ledgers: tx.ledgers ?? deps.ledgers,
    sequences: tx.sequences,
    financialYears: deps.financialYears,
  })

  const postAndRecord = (
    userId: string,
    work: (tx: CashBankDependencies) => Promise<CashBankEntryRecord>,
  ) =>
    deps.transaction(async (tx) => {
      const entry = await work(withDeps(tx))
      await recordDocumentEvent(tx.audit, {
        companyId: entry.companyId,
        actorUserId: userId,
        action: `${entry.kind}.${entry.status}`,
        entityType: 'cash_bank_entry',
        entityId: entry.id,
        documentNumber: entry.entryNumber,
        amount: entry.amount,
      })
      return entry
    })

  const findCompany = async (companyId: string) =>
    (await listCompaniesByIds(deps.companies, [companyId])).at(0)

  async function syncInvoiceDetails(
    before: PrintableAccount | undefined,
    account: PrintableAccount,
    companyId: string,
    print: boolean,
  ) {
    const company = await findCompany(companyId)
    if (!company) return
    if (!print && !(before && isPrinted(company, before))) return
    const upiId = print
      ? account.upiId || company.upiId
      : before?.upiId === company.upiId
        ? ''
        : company.upiId
    await updateCompanyProfile(deps.companies, companyId, {
      addressLine1: company.addressLine1,
      addressLine2: company.addressLine2,
      city: company.city,
      pincode: company.pincode,
      pan: company.pan,
      contactPhone: company.contactPhone,
      contactEmail: company.contactEmail,
      authorizedSignatory: company.authorizedSignatory,
      logoUrl: company.logoUrl,
      invoiceTerms: company.invoiceTerms,
      invoiceTemplate: company.invoiceTemplate,
      bankName: print ? account.name : '',
      bankAccountNumber: print ? account.accountNumber : '',
      bankIfsc: print ? account.ifsc : '',
      upiId,
    })
  }

  return {
    accounts: capabilityProcedure('view')
      .input(companyInput)
      .query(async ({ input }) => {
        const [accounts, company] = await Promise.all([
          listCashBankAccounts(readDeps, input.companyId),
          findCompany(input.companyId),
        ])
        return accounts.map((account) => ({
          ...account,
          printOnInvoice:
            account.type === 'bank' && isPrinted(company, account),
        }))
      }),
    transactions: capabilityProcedure('view')
      .input(
        companyInput.extend({
          ledgerAccountId: z.string().uuid(),
          from: dateSchema.optional(),
          to: dateSchema.optional(),
        }),
      )
      .query(({ input }) => buildAccountTransactions(deps, input)),
    saveBankAccount: capabilityProcedure('post_voucher')
      .input(bankAccountInput)
      .mutation(async ({ ctx, input }) => {
        const { printOnInvoice, ...details } = input
        const before = input.ledgerAccountId
          ? (await listCashBankAccounts(readDeps, input.companyId)).find(
              (row) => row.ledgerAccountId === input.ledgerAccountId,
            )
          : undefined
        const account = await deps.transaction(async (tx) => {
          const saved = await saveBankAccount(withDeps(tx), details)
          await recordMasterEvent(tx.audit, {
            companyId: saved.companyId,
            actorUserId: ctx.userId,
            action: input.ledgerAccountId
              ? 'bank_account.updated'
              : 'bank_account.created',
            entityType: 'bank_account',
            entityId: saved.id,
            label: saved.name,
          })
          return saved
        })
        // What prints on invoices is part of the company profile.
        if (
          printOnInvoice !== undefined &&
          roleHasCapability(ctx.membership.role, 'manage_company')
        ) {
          await syncInvoiceDetails(
            before,
            account,
            input.companyId,
            printOnInvoice,
          )
        }
        return account
      }),
    removeBankAccount: capabilityProcedure('post_voucher')
      .input(companyInput.extend({ ledgerAccountId: z.string().uuid() }))
      .mutation(({ ctx, input }) =>
        deps.transaction(async (tx) => {
          const account = await removeBankAccount(withDeps(tx), input)
          await recordMasterEvent(tx.audit, {
            companyId: account.companyId,
            actorUserId: ctx.userId,
            action: 'bank_account.removed',
            entityType: 'bank_account',
            entityId: account.id,
            label: account.name,
          })
          return account
        }),
      ),
    transfer: capabilityProcedure('post_voucher')
      .input(
        companyInput.extend({
          fromAccountId: z.string().uuid(),
          toAccountId: z.string().uuid(),
          amount: amountSchema,
          entryDate: dateSchema,
          narration: noteSchema,
        }),
      )
      .mutation(({ ctx, input }) =>
        postAndRecord(ctx.userId, (tx) => postTransfer(tx, input)),
      ),
    adjust: capabilityProcedure('post_voucher')
      .input(
        companyInput.extend({
          accountId: z.string().uuid(),
          direction: z.enum(['add', 'reduce']),
          reason: z.string().min(1),
          amount: amountSchema,
          entryDate: dateSchema,
          narration: noteSchema,
        }),
      )
      .mutation(({ ctx, input }) =>
        postAndRecord(ctx.userId, (tx) => adjustBalance(tx, input)),
      ),
    cancelEntry: capabilityProcedure('post_voucher')
      .input(companyInput.extend({ id: z.string().uuid() }))
      .mutation(({ ctx, input }) =>
        postAndRecord(ctx.userId, (tx) =>
          cancelCashBankEntry(tx, {
            companyId: input.companyId,
            entryId: input.id,
          }),
        ),
      ),
    income: capabilityProcedure('view')
      .input(companyInput)
      .query(async ({ input }) =>
        (await deps.cashBank.listEntries(input.companyId)).filter(
          (entry) => entry.kind === 'other_income',
        ),
      ),
    addIncomeCategory: capabilityProcedure('post_voucher')
      .input(companyInput.extend({ name: z.string().trim().min(1).max(80) }))
      .mutation(({ ctx, input }) =>
        deps.transaction(async (tx) => {
          const category = await createGroupLedger(tx.ledgers ?? deps.ledgers, {
            companyId: input.companyId,
            group: 'income',
            name: input.name,
          })
          await recordMasterEvent(tx.audit, {
            companyId: input.companyId,
            actorUserId: ctx.userId,
            action: 'income_category.created',
            entityType: 'ledger_account',
            entityId: category.id,
            label: category.name,
          })
          return category
        }),
      ),
    addIncome: capabilityProcedure('post_voucher')
      .input(
        companyInput.extend({
          categoryId: z.string().uuid(),
          accountId: z.string().uuid(),
          amount: amountSchema,
          entryDate: dateSchema,
          narration: noteSchema,
        }),
      )
      .mutation(({ ctx, input }) =>
        postAndRecord(ctx.userId, (tx) => postOtherIncome(tx, input)),
      ),
    loans: capabilityProcedure('view')
      .input(companyInput)
      .query(({ input }) => listLoanAccounts(readDeps, input.companyId)),
    loanStatement: capabilityProcedure('view')
      .input(companyInput.extend({ loanId: z.string().uuid() }))
      .query(({ input }) => buildLoanStatement(readDeps, input)),
    createLoan: capabilityProcedure('post_voucher')
      .input(
        companyInput.extend({
          ...loanDetailsShape,
          openingBalance: amountSchema,
          openingDate: dateSchema,
          receivedIntoAccountId: z.string().uuid().optional(),
          processingFee: optionalAmount,
          feePaidFromAccountId: z.string().uuid().optional(),
        }),
      )
      .mutation(({ ctx, input }) =>
        deps.transaction(async (tx) => {
          const loan = await createLoan(withDeps(tx), input)
          await recordMasterEvent(tx.audit, {
            companyId: loan.companyId,
            actorUserId: ctx.userId,
            action: 'loan.created',
            entityType: 'loan',
            entityId: loan.id,
            label: loan.name,
            details: { amount: loan.openingBalance },
          })
          return loan
        }),
      ),
    updateLoan: capabilityProcedure('post_voucher')
      .input(
        companyInput.extend({ ...loanDetailsShape, loanId: z.string().uuid() }),
      )
      .mutation(({ ctx, input }) =>
        deps.transaction(async (tx) => {
          const loan = await updateLoan(withDeps(tx), input)
          await recordMasterEvent(tx.audit, {
            companyId: loan.companyId,
            actorUserId: ctx.userId,
            action: 'loan.updated',
            entityType: 'loan',
            entityId: loan.id,
            label: loan.name,
          })
          return loan
        }),
      ),
    removeLoan: capabilityProcedure('post_voucher')
      .input(companyInput.extend({ loanId: z.string().uuid() }))
      .mutation(({ ctx, input }) =>
        deps.transaction(async (tx) => {
          const loan = await removeLoan(withDeps(tx), input)
          await recordMasterEvent(tx.audit, {
            companyId: loan.companyId,
            actorUserId: ctx.userId,
            action: 'loan.removed',
            entityType: 'loan',
            entityId: loan.id,
            label: loan.name,
          })
          return loan
        }),
      ),
    repayLoan: capabilityProcedure('post_voucher')
      .input(
        loanEntryInput.extend({
          principal: z.union([z.literal(''), amountSchema]),
          interest: optionalAmount,
        }),
      )
      .mutation(({ ctx, input }) =>
        postAndRecord(ctx.userId, (tx) => postLoanRepayment(tx, input)),
      ),
    addToLoan: capabilityProcedure('post_voucher')
      .input(loanEntryInput.extend({ amount: amountSchema }))
      .mutation(({ ctx, input }) =>
        postAndRecord(ctx.userId, (tx) => postAdditionalLoan(tx, input)),
      ),
    chargeLoan: capabilityProcedure('post_voucher')
      .input(loanEntryInput.extend({ amount: amountSchema }))
      .mutation(({ ctx, input }) =>
        postAndRecord(ctx.userId, (tx) => postLoanFee(tx, input)),
      ),
  } satisfies TRPCRouterRecord
}
