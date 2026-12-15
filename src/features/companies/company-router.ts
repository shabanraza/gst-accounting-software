import { TRPCError } from '@trpc/server'
import { z } from 'zod'

import { diffFields, recordMasterEvent } from '#/features/audit/audit-service.ts'
import {
  ensureSystemLedgers,
  listLedgerAccountsByCompany,
} from '#/features/accounting/chart-of-accounts.ts'
import {
  emptyCompanyProfile,
  listCompaniesByIds,
  updateCompanyProfile,
} from '#/features/companies/company-service.ts'
import { createFinancialYear } from '#/features/companies/financial-year-service.ts'
import { listRoleCapabilities } from '#/features/companies/membership-service.ts'
import { createCompanyWithSetup } from '#/features/companies/company-setup-service.ts'
import { INVOICE_TEMPLATES } from '#/features/documents/invoice-template.ts'
import { ensureDefaultGodowns } from '#/features/inventory/godown-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'
import { protectedProcedure } from '#/integrations/trpc/init.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { AuditLogRepository } from '#/features/audit/audit-service.ts'
import type { CompanyRepository } from '#/features/companies/company-service.ts'
import type { CompanySetupDependencies } from '#/features/companies/company-setup-service.ts'

const createCompanyInputSchema = z
  .object({
    legalName: z.string().min(1),
    tradeName: z.string().min(1),
    gstin: z
      .union([z.string().trim().min(1), z.null()])
      .optional()
      .transform((value) => value ?? null),
    stateCode: z.string().length(2),
    financialYearStart: z.string().min(1),
    businessType: z.enum([
      'trading',
      'wholesale',
      'retail',
      'manufacturing_light',
      'services',
      'distribution',
      'custom',
    ]),
    addressLine1: z.string().trim().optional(),
    addressLine2: z.string().trim().optional(),
    city: z.string().trim().optional(),
    pincode: z.string().trim().optional(),
  })
  // A GST tax invoice must carry the supplier's address (CGST Rule 46).
  .refine(
    (input) =>
      !input.gstin ||
      Boolean(input.addressLine1 && input.city && input.pincode),
    {
      message:
        'Address, city and PIN code are required for a GST-registered company',
      path: ['addressLine1'],
    },
  )

const ensureWorkspaceInputSchema = z.object({
  preferredCompanyId: z.string().uuid().optional(),
})

const updateProfileInputSchema = z.object({
  companyId: z.string().uuid(),
  addressLine1: z.string(),
  addressLine2: z.string(),
  city: z.string(),
  pincode: z.string(),
  pan: z.string(),
  contactPhone: z.string(),
  contactEmail: z.string(),
  bankName: z.string(),
  bankAccountNumber: z.string(),
  bankIfsc: z.string(),
  authorizedSignatory: z.string(),
  logoUrl: z.string(),
  invoiceTerms: z.string(),
  upiId: z.string().max(330).default(''),
  // Omitted by older clients: the saved choice is kept.
  invoiceTemplate: z.enum(INVOICE_TEMPLATES).optional(),
})

export type CompaniesRouterDependencies = CompanySetupDependencies

const profileFields = Object.keys(emptyCompanyProfile) as Array<
  keyof typeof emptyCompanyProfile
>

async function listCompaniesForUser(
  deps: CompaniesRouterDependencies,
  userId: string,
) {
  const memberships = await deps.memberships.listByUserId(userId)
  const companyIds = memberships.map((membership) => membership.companyId)
  return listCompaniesByIds(deps.companies, companyIds)
}

export const createCompaniesRouter = (deps: CompaniesRouterDependencies) =>
  ({
    list: protectedProcedure.query(({ ctx }) => {
      return listCompaniesForUser(deps, ctx.userId)
    }),
    updateProfile: capabilityProcedure('manage_company')
      .input(updateProfileInputSchema)
      .mutation(async ({ ctx, input }) => {
        const { companyId, ...profile } = input
        const existing = (
          await listCompaniesByIds(deps.companies, [companyId])
        ).at(0)
        // Copied: the in-memory repository updates the record in place.
        const before = existing ? { ...existing } : undefined
        const company = await updateCompanyProfile(
          deps.companies,
          companyId,
          {
            ...profile,
            invoiceTemplate:
              profile.invoiceTemplate ?? existing?.invoiceTemplate ?? 'classic',
          },
        )
        if (before && company) {
          await recordMasterEvent(deps.audit, {
            companyId,
            actorUserId: ctx.userId,
            action: 'company.profile_updated',
            entityType: 'company',
            entityId: companyId,
            label: company.tradeName,
            changes: diffFields(before, company, profileFields, {
              hidden: ['bankAccountNumber', 'logoUrl'],
            }),
          })
        }
        return company
      }),
    createWithSetup: protectedProcedure
      .input(createCompanyInputSchema)
      .mutation(({ ctx, input }) => {
        const setupDeps: CompanySetupDependencies = deps

        return createCompanyWithSetup(setupDeps, {
          ...input,
          accountId: ctx.userId,
          ownerUserId: ctx.userId,
        })
      }),
    ensureWorkspace: protectedProcedure
      .input(ensureWorkspaceInputSchema)
      .mutation(async ({ ctx, input }) => {
        const existing = await listCompaniesForUser(deps, ctx.userId)
        const company =
          (input.preferredCompanyId
            ? existing.find((entry) => entry.id === input.preferredCompanyId)
            : undefined) ?? existing.at(0)

        if (!company) {
          throw new TRPCError({
            code: 'NOT_FOUND',
            message: 'No company found for this account',
          })
        }

        await ensureSystemLedgers(deps.ledgers, {
          companyId: company.id,
          businessType: company.businessType,
        })
        const ledgers = await listLedgerAccountsByCompany(
          deps.ledgers,
          company.id,
        )

        const ledgerBySystemKey = Object.fromEntries(
          ledgers
            .filter((ledger) => ledger.systemKey)
            .map((ledger) => [ledger.systemKey, ledger.id]),
        ) as Record<string, string>

        const godowns = await ensureDefaultGodowns(deps.godowns, company.id)

        const financialYears = await deps.financialYears.listByCompanyId(
          company.id,
        )
        let activeFinancialYear =
          financialYears.find((entry) => entry.isActive) ?? financialYears.at(0)

        if (!activeFinancialYear) {
          activeFinancialYear = await createFinancialYear(deps.financialYears, {
            companyId: company.id,
            startDate: company.financialYearStart,
            isActive: true,
          })
        }

        const membership = await deps.memberships.findByCompanyAndUser(
          company.id,
          ctx.userId,
        )

        return {
          company,
          companies: existing,
          ledgers,
          ledgerBySystemKey,
          godowns,
          activeFinancialYearId: activeFinancialYear.id,
          membershipRole: membership?.role ?? null,
          capabilities: membership
            ? [...listRoleCapabilities(membership.role)]
            : [],
        }
      }),
  }) satisfies TRPCRouterRecord
