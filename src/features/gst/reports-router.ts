import { buildAccountantExport } from '#/features/exports/accountant-export-service.ts'
import { buildTallyXml } from '#/features/exports/tally-xml-export-service.ts'
import { buildCashBook } from '#/features/accounting/cash-book-service.ts'
import { buildDayBook } from '#/features/accounting/day-book-service.ts'
import { buildHsnSummary } from '#/features/gst/hsn-summary-service.ts'
import { buildGstDocuments } from '#/features/gst/gst-report-documents.ts'
import {
  buildGstr1Json,
  buildGstr1Report,
} from '#/features/gst/gstr1-report-service.ts'
import { buildGstr3bReport } from '#/features/gst/gstr3b-report-service.ts'
import {
  buildBalanceSheet,
  buildProfitAndLoss,
  buildTrialBalance,
} from '#/features/accounting/financial-reports.ts'
import {
  buildPayablesAgeing,
  buildReceivablesAgeing,
} from '#/features/accounting/ageing-service.ts'
import { buildPartyLedger } from '#/features/parties/party-ledger-service.ts'
import { buildPartyStatement } from '#/features/parties/party-statement-service.ts'
import {
  buildStockLedger,
  buildStockSummary,
} from '#/features/inventory/stock-ledger-service.ts'
import { buildStockValuation } from '#/features/inventory/stock-valuation-service.ts'
import { reconcileGstr1 } from '#/features/gst/gstr1-reconciliation-service.ts'
import {
  reconcileGstr2b,
  setGstr2bItcDecision,
} from '#/features/gst/gstr2b-reconciliation-service.ts'
import { buildGstr3bWorkingReport } from '#/features/gst/gstr3b-working-service.ts'
import { gstReconciliationRepository } from '#/features/gst/gst-reconciliation-store.ts'
import { z } from 'zod'

import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type { ExpenseRepository } from '#/features/expenses/expense-service.ts'
import type { ItemRepository } from '#/features/inventory/item-service.ts'
import type {
  StockBalanceRepository,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'
import type { PartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type { PaymentVoucherRepository } from '#/features/payments/payment-voucher-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import type { CreditDebitNoteRepository } from '#/features/returns/credit-debit-note-service.ts'
import type { SalesInvoiceRepository } from '#/features/sales/sales-invoice-service.ts'

const reportInputSchema = z.object({
  companyId: z.string().uuid(),
  companyStateCode: z.string().length(2),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
})

const companyAndPartyInputSchema = z.object({
  companyId: z.string().uuid(),
  partyId: z.string().uuid(),
})

const companyAndItemInputSchema = z.object({
  companyId: z.string().uuid(),
  itemId: z.string().uuid(),
})

const gstPortalRowSchema = z.object({
  supplierGstin: z.string(),
  supplierInvoiceNumber: z.string(),
  invoiceDate: z.string(),
  taxableAmount: z.string(),
  cgstAmount: z.string().default('0.00'),
  sgstAmount: z.string().default('0.00'),
  igstAmount: z.string().default('0.00'),
  totalGstAmount: z.string(),
})

const gstr2bReconciliationInputSchema = z.object({
  companyId: z.string().uuid(),
  companyStateCode: z.string().length(2),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
  portalRows: z.array(gstPortalRowSchema),
})

const gstr1ReconciliationInputSchema = z.object({
  companyId: z.string().uuid(),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
  portalRows: z.array(
    z.object({
      customerGstin: z.string(),
      invoiceNumber: z.string(),
      invoiceDate: z.string(),
      taxableAmount: z.string(),
      cgstAmount: z.string().default('0.00'),
      sgstAmount: z.string().default('0.00'),
      igstAmount: z.string().default('0.00'),
      totalGstAmount: z.string(),
    }),
  ),
})

/** Without dates the figures cover everything recorded so far. */
const accountsPeriodInputSchema = z.object({
  companyId: z.string().uuid(),
  startDate: z.string().date().optional(),
  endDate: z.string().date().optional(),
})

const gstr2bItcDecisionInputSchema = z.object({
  companyId: z.string().uuid(),
  companyStateCode: z.string().length(2),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
  rowKey: z.string().min(1),
  status: z.enum(['pending', 'accepted', 'rejected']),
  portalRows: z.array(gstPortalRowSchema),
})

const gstr3bWorkingInputSchema = z.object({
  companyId: z.string().uuid(),
  companyStateCode: z.string().length(2),
  periodStart: z.string().min(1),
  periodEnd: z.string().min(1),
  portalRows: z.array(gstPortalRowSchema),
})

type ReportsRouterDeps = {
  invoices: SalesInvoiceRepository
  bills: PurchaseBillRepository
  parties: PartyRepository
  ledgers: LedgerAccountRepository
  postings: LedgerPostingRepository
  notes: CreditDebitNoteRepository
  stockMovements: StockMovementRepository
  stockBalances: StockBalanceRepository
  items: ItemRepository
  vouchers: PaymentVoucherRepository
  openingBalances: PartyOpeningBalanceRepository
  expenses: ExpenseRepository
}

async function loadGstr1Report(
  deps: ReportsRouterDeps,
  input: z.infer<typeof reportInputSchema>,
) {
  const [documents, periodInvoices] = await Promise.all([
    buildGstDocuments({
      companyId: input.companyId,
      companyStateCode: input.companyStateCode,
      invoices: deps.invoices,
      bills: deps.bills,
      parties: deps.parties,
      notes: deps.notes,
      items: deps.items,
      expenses: deps.expenses,
    }),
    deps.invoices.listByCompanyId(input.companyId, {
      includeLines: false,
      startDate: input.periodStart,
      endDate: input.periodEnd,
    }),
  ])
  return buildGstr1Report({
    companyId: input.companyId,
    periodStart: input.periodStart,
    periodEnd: input.periodEnd,
    documents,
    cancelledInvoices: periodInvoices
      .filter((invoice) => invoice.status === 'cancelled')
      .map((invoice) => ({
        companyId: invoice.companyId,
        invoiceNumber: invoice.invoiceNumber,
        documentDate: invoice.invoiceDate,
      })),
  })
}

export const createReportsRouter = (deps: ReportsRouterDeps) =>
  ({
    gstr1: capabilityProcedure('view_reports')
      .input(reportInputSchema)
      .query(({ input }) => loadGstr1Report(deps, input)),
    gstr3b: capabilityProcedure('view_reports')
      .input(reportInputSchema)
      .query(async ({ input }) => {
        const documents = await buildGstDocuments({
          companyId: input.companyId,
          companyStateCode: input.companyStateCode,
          invoices: deps.invoices,
          bills: deps.bills,
          parties: deps.parties,
          notes: deps.notes,
          expenses: deps.expenses,
        })
        return buildGstr3bReport({
          companyId: input.companyId,
          periodStart: input.periodStart,
          periodEnd: input.periodEnd,
          documents,
        })
      }),
    trialBalance: capabilityProcedure('view_reports')
      .input(accountsPeriodInputSchema)
      .query(async ({ input }) => {
        const report = await buildTrialBalance(
          { ledgers: deps.ledgers, postings: deps.postings },
          input.companyId,
          { startDate: input.startDate, endDate: input.endDate },
        )
        return report.rows.map((row) => ({
          id: row.accountId,
          code: row.code,
          name: row.name,
          accountType: row.accountType,
          debit: row.balanceType === 'debit' ? row.balance : '0.00',
          credit: row.balanceType === 'credit' ? row.balance : '0.00',
        }))
      }),
    profitAndLoss: capabilityProcedure('view_reports')
      .input(accountsPeriodInputSchema)
      .query(({ input }) => {
        return buildProfitAndLoss(
          { ledgers: deps.ledgers, postings: deps.postings },
          input.companyId,
          { startDate: input.startDate, endDate: input.endDate },
        )
      }),
    balanceSheet: capabilityProcedure('view_reports')
      .input(accountsPeriodInputSchema)
      .query(({ input }) => {
        return buildBalanceSheet(
          { ledgers: deps.ledgers, postings: deps.postings },
          input.companyId,
          { startDate: input.startDate, endDate: input.endDate },
        )
      }),
    partyLedger: capabilityProcedure('view_reports')
      .input(companyAndPartyInputSchema)
      .query(({ input }) => {
        return buildPartyLedger(
          { invoices: deps.invoices, bills: deps.bills, notes: deps.notes },
          input.companyId,
          input.partyId,
        )
      }),
    partyStatement: capabilityProcedure('view_reports')
      .input(
        companyAndPartyInputSchema.extend({
          from: z.string().date(),
          to: z.string().date(),
        }),
      )
      .query(({ input }) => buildPartyStatement(deps, input)),
    receivablesAgeing: capabilityProcedure('view_reports')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(({ input }) => {
        return buildReceivablesAgeing(
          {
            invoices: deps.invoices,
            parties: deps.parties,
            openingBalances: deps.openingBalances,
          },
          input.companyId,
        )
      }),
    payablesAgeing: capabilityProcedure('view_reports')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(({ input }) => {
        return buildPayablesAgeing(
          {
            bills: deps.bills,
            parties: deps.parties,
            openingBalances: deps.openingBalances,
          },
          input.companyId,
        )
      }),
    stockSummary: capabilityProcedure('view_reports')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(({ input }) => {
        return buildStockSummary(
          { balances: deps.stockBalances, items: deps.items },
          input.companyId,
        )
      }),
    stockValuation: capabilityProcedure('view_reports')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(({ input }) => {
        return buildStockValuation(
          { balances: deps.stockBalances, items: deps.items },
          input.companyId,
        )
      }),
    stockLedger: capabilityProcedure('view_reports')
      .input(companyAndItemInputSchema)
      .query(({ input }) => {
        return buildStockLedger(
          { movements: deps.stockMovements },
          input.companyId,
          input.itemId,
        )
      }),
    gstr1Json: capabilityProcedure('view_reports')
      .input(reportInputSchema.extend({ companyGstin: z.string().length(15) }))
      .query(async ({ input }) => {
        const report = await loadGstr1Report(deps, input)
        return buildGstr1Json(report, input.companyGstin)
      }),
    gstr2bReconciliation: capabilityProcedure('view_reports')
      .input(gstr2bReconciliationInputSchema)
      .query(({ input }) => {
        return reconcileGstr2b(
          {
            bills: deps.bills,
            parties: deps.parties,
            recon: gstReconciliationRepository,
            expenses: deps.expenses,
          },
          input,
        )
      }),
    setGstr2bItcDecision: capabilityProcedure('manage_gst')
      .input(gstr2bItcDecisionInputSchema)
      .mutation(({ input }) => {
        return setGstr2bItcDecision(
          {
            recon: gstReconciliationRepository,
            bills: deps.bills,
            parties: deps.parties,
            expenses: deps.expenses,
          },
          input,
        )
      }),
    gstr1Reconciliation: capabilityProcedure('view_reports')
      .input(gstr1ReconciliationInputSchema)
      .mutation(({ input }) => {
        return reconcileGstr1(
          { invoices: deps.invoices, parties: deps.parties },
          input,
        )
      }),
    gstr3bWorking: capabilityProcedure('view_reports')
      .input(gstr3bWorkingInputSchema)
      .mutation(async ({ input }) => {
        const documents = await buildGstDocuments({
          companyId: input.companyId,
          companyStateCode: input.companyStateCode,
          invoices: deps.invoices,
          bills: deps.bills,
          parties: deps.parties,
          notes: deps.notes,
          expenses: deps.expenses,
        })
        return buildGstr3bWorkingReport(
          {
            bills: deps.bills,
            parties: deps.parties,
            recon: gstReconciliationRepository,
            expenses: deps.expenses,
          },
          { ...input, documents },
        )
      }),
    dayBook: capabilityProcedure('view_reports')
      .input(reportInputSchema)
      .query(async ({ input }) => {
        return buildDayBook(deps.postings, input.companyId, {
          startDate: input.periodStart,
          endDate: input.periodEnd,
        })
      }),
    cashBook: capabilityProcedure('view_reports')
      .input(reportInputSchema)
      .query(async ({ input }) => {
        return buildCashBook(
          { postings: deps.postings, ledgers: deps.ledgers },
          input.companyId,
          { startDate: input.periodStart, endDate: input.periodEnd },
        )
      }),
    hsnSummary: capabilityProcedure('view_reports')
      .input(reportInputSchema)
      .query(async ({ input }) => {
        return buildHsnSummary(
          { invoices: deps.invoices, items: deps.items },
          input.companyId,
          { startDate: input.periodStart, endDate: input.periodEnd },
        )
      }),
    accountantExport: capabilityProcedure('view_reports')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(async ({ input }) => {
        return buildAccountantExport(
          {
            ledgers: deps.ledgers,
            postings: deps.postings,
            invoices: deps.invoices,
            bills: deps.bills,
          },
          input.companyId,
        )
      }),
    tallyExport: capabilityProcedure('view_reports')
      .input(reportInputSchema)
      .query(async ({ input }) => {
        const [
          ledgers,
          parties,
          items,
          entries,
          invoices,
          bills,
          notes,
          openingBalances,
        ] = await Promise.all([
          deps.ledgers.listByCompanyId(input.companyId),
          deps.parties.listByCompanyId(input.companyId),
          deps.items.listByCompanyId(input.companyId),
          deps.postings.listByCompanyId(input.companyId),
          deps.invoices.listByCompanyId(input.companyId),
          deps.bills.listByCompanyId(input.companyId),
          deps.notes.listByCompanyId(input.companyId),
          deps.openingBalances.listByCompanyId(input.companyId),
        ])
        return buildTallyXml({
          companyStateCode: input.companyStateCode,
          from: input.periodStart,
          to: input.periodEnd,
          ledgers,
          parties,
          items,
          entries,
          invoices,
          bills,
          notes,
          openingBalances,
        })
      }),
  }) satisfies TRPCRouterRecord
