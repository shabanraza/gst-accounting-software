import { TRPCError } from '@trpc/server'
import { z } from 'zod'

import {
  diffFields,
  recordMasterEvent,
} from '#/features/audit/audit-service.ts'
import { isExportSupply } from '#/features/gst/export-supply.ts'
import {
  createParty,
  ensureWalkInCustomer,
  listPartiesByCompany,
  updateParty,
} from '#/features/parties/party-service.ts'
import { setPartyOpeningBalance } from '#/features/parties/party-opening-balance-service.ts'
import { buildPartyBalances } from '#/features/parties/party-balance-service.ts'
import { buildPartyStatement } from '#/features/parties/party-statement-service.ts'
import { gstinError } from '#/features/tools/gstin-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { PostingTransaction } from '#/features/accounting/posting-transaction.ts'
import type { AuditLogRepository } from '#/features/audit/audit-service.ts'
import type { FinancialYearRepository } from '#/features/companies/financial-year-service.ts'
import type { PartyStatementDependencies } from '#/features/parties/party-statement-service.ts'
import type { PartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-service.ts'
import type {
  PartyRecord,
  PartyRepository,
} from '#/features/parties/party-service.ts'

const partyGstinSchema = z
  .union([z.string().trim().min(1), z.null()])
  .optional()
  .transform((value) => value?.replace(/\s+/g, '').toUpperCase() ?? null)

function assertValidGstin(gstin: string | null) {
  const message = gstinError(gstin ?? '')
  if (message) throw new TRPCError({ code: 'BAD_REQUEST', message })
}

function assertValidExportParty(input: {
  stateCode: string
  partyType: string
  gstin: string | null
}) {
  if (!isExportSupply(input.stateCode)) return
  const message =
    input.partyType !== 'customer'
      ? 'Only customers can be outside India.'
      : input.gstin
        ? 'A customer outside India cannot have a GSTIN.'
        : null
  if (message) throw new TRPCError({ code: 'BAD_REQUEST', message })
}

const partyContactFieldsSchema = {
  pan: z.string().optional().default(''),
  addressLine1: z.string().optional().default(''),
  addressLine2: z.string().optional().default(''),
  city: z.string().optional().default(''),
  pincode: z.string().optional().default(''),
  contactPhone: z.string().optional().default(''),
  contactEmail: z.string().optional().default(''),
  billingAddress: z.string().optional().default(''),
  shippingAddress: z.string().optional().default(''),
}

const createPartyInputSchema = z.object({
  companyId: z.string().uuid(),
  name: z.string().min(1),
  partyType: z.enum(['customer', 'supplier', 'both']),
  gstin: partyGstinSchema,
  stateCode: z.string().length(2),
  creditLimit: z.string().nullable(),
  paymentTermsDays: z.number().int().min(0),
  receivableAccountId: z.string().uuid().nullable(),
  payableAccountId: z.string().uuid().nullable(),
  priceListId: z.string().uuid().nullable().optional(),
  wholesalePrice: z.boolean().optional(),
  partyGroup: z.string().max(60).optional(),
  whatsappNumber: z.string().max(20).optional(),
  gstType: z.enum(['', 'regular', 'composition']).optional(),
  ...partyContactFieldsSchema,
})

const updatePartyInputSchema = z.object({
  id: z.string().uuid(),
  companyId: z.string().uuid(),
  name: z.string().min(1),
  partyType: z.enum(['customer', 'supplier', 'both']),
  gstin: partyGstinSchema,
  stateCode: z.string().length(2),
  creditLimit: z.string().nullable(),
  paymentTermsDays: z.number().int().min(0),
  priceListId: z.string().uuid().nullable().optional(),
  wholesalePrice: z.boolean().optional(),
  partyGroup: z.string().max(60).optional(),
  whatsappNumber: z.string().max(20).optional(),
  gstType: z.enum(['', 'regular', 'composition']).optional(),
  ...partyContactFieldsSchema,
})

const listPartiesInputSchema = z.object({
  companyId: z.string().uuid(),
})

const setOpeningBalanceInputSchema = z.object({
  companyId: z.string().uuid(),
  partyId: z.string().uuid(),
  side: z.enum(['receivable', 'payable']),
  amount: z.string(),
  asOfDate: z.string().date().optional(),
})

type OpeningBalanceRouterDeps = {
  transaction: PostingTransaction
  ledgers: LedgerAccountRepository
  financialYears: FinancialYearRepository
  openingBalances: PartyOpeningBalanceRepository
}

// Billing/shipping addresses are built from the address fields, so skip them.
const auditedPartyFields = [
  'name',
  'partyType',
  'gstin',
  'stateCode',
  'creditLimit',
  'paymentTermsDays',
  'priceListId',
  'wholesalePrice',
  'partyGroup',
  'whatsappNumber',
  'gstType',
  'pan',
  'addressLine1',
  'addressLine2',
  'city',
  'pincode',
  'contactPhone',
  'contactEmail',
] as const satisfies ReadonlyArray<keyof PartyRecord>

export const createPartiesRouter = (
  repository: PartyRepository,
  audit: AuditLogRepository,
  opening: OpeningBalanceRouterDeps,
  books: Omit<PartyStatementDependencies, 'parties' | 'openingBalances'>,
) =>
  ({
    list: capabilityProcedure('view')
      .input(listPartiesInputSchema)
      .query(({ input }) => {
        return listPartiesByCompany(repository, input.companyId)
      }),
    /** What each party owes (above zero) or is owed (below zero). */
    balances: capabilityProcedure('view')
      .input(listPartiesInputSchema)
      .query(({ input }) =>
        buildPartyBalances(
          {
            ...books,
            parties: repository,
            openingBalances: opening.openingBalances,
          },
          input.companyId,
        ),
      ),
    /** One party's documents, receipts and payments, with a running balance. */
    transactions: capabilityProcedure('view')
      .input(
        z.object({
          companyId: z.string().uuid(),
          partyId: z.string().uuid(),
          from: z.string().date(),
          to: z.string().date(),
        }),
      )
      .query(({ input }) =>
        buildPartyStatement(
          {
            ...books,
            parties: repository,
            openingBalances: opening.openingBalances,
          },
          input,
        ),
      ),
    listOpeningBalances: capabilityProcedure('view')
      .input(listPartiesInputSchema)
      .query(({ input }) =>
        opening.openingBalances.listByCompanyId(input.companyId),
      ),
    // Posts a journal entry, so it needs the voucher capability.
    setOpeningBalance: capabilityProcedure('post_voucher')
      .input(setOpeningBalanceInputSchema)
      .mutation(({ ctx, input }) =>
        opening.transaction(async (tx) => {
          const before = await tx.openingBalances.findByPartyId(
            input.companyId,
            input.partyId,
          )
          const record = await setPartyOpeningBalance(
            {
              parties: tx.parties,
              ledgers: opening.ledgers,
              posting: tx.posting,
              financialYears: opening.financialYears,
              openingBalances: tx.openingBalances,
            },
            input,
          )
          const changed =
            before?.amount !== record?.amount ||
            before?.side !== record?.side ||
            before?.asOfDate !== record?.asOfDate
          if (changed) {
            const party = await tx.parties.findById(input.partyId)
            await recordMasterEvent(tx.audit, {
              companyId: input.companyId,
              actorUserId: ctx.userId,
              action: 'party.opening_balance_set',
              entityType: 'party',
              entityId: input.partyId,
              label: party?.name ?? '',
              details: {
                side: record?.side ?? before?.side ?? input.side,
                amount: record?.amount ?? '0.00',
              },
            })
          }
          return record
        }),
      ),
    // A cashier opens the counter, so this needs only the sales capability.
    ensureWalkIn: capabilityProcedure('post_sales')
      .input(
        z.object({
          companyId: z.string().uuid(),
          stateCode: z.string().length(2),
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const receivable = (
          await opening.ledgers.listByCompanyId(input.companyId)
        ).find((account) => account.systemKey === 'customer_receivable')
        if (!receivable) {
          throw new TRPCError({
            code: 'BAD_REQUEST',
            message: 'Customer receivable ledger is missing',
          })
        }
        const { party, created } = await ensureWalkInCustomer(repository, {
          companyId: input.companyId,
          stateCode: input.stateCode,
          receivableAccountId: receivable.id,
        })
        if (created) {
          await recordMasterEvent(audit, {
            companyId: party.companyId,
            actorUserId: ctx.userId,
            action: 'party.created',
            entityType: 'party',
            entityId: party.id,
            label: party.name,
          })
        }
        return party
      }),
    create: capabilityProcedure('manage_masters')
      .input(createPartyInputSchema)
      .mutation(async ({ ctx, input }) => {
        assertValidGstin(input.gstin)
        assertValidExportParty(input)
        const party = await createParty(repository, input)
        await recordMasterEvent(audit, {
          companyId: party.companyId,
          actorUserId: ctx.userId,
          action: 'party.created',
          entityType: 'party',
          entityId: party.id,
          label: party.name,
        })
        return party
      }),
    update: capabilityProcedure('manage_masters')
      .input(updatePartyInputSchema)
      .mutation(async ({ ctx, input }) => {
        const before = await repository.findById(input.id)
        // A party imported with a bad GSTIN stays editable until it is changed.
        if (input.gstin !== before?.gstin) assertValidGstin(input.gstin)
        assertValidExportParty(input)
        const party = await updateParty(repository, input)
        if (before) {
          await recordMasterEvent(audit, {
            companyId: party.companyId,
            actorUserId: ctx.userId,
            action: 'party.updated',
            entityType: 'party',
            entityId: party.id,
            label: party.name,
            changes: diffFields(before, party, auditedPartyFields),
          })
        }
        return party
      }),
  }) satisfies TRPCRouterRecord
