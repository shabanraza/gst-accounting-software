import { z } from 'zod'

import {
  diffFields,
  recordMasterEvent,
} from '#/features/audit/audit-service.ts'
import {
  companySettingsPatchSchema,
  numberedDocuments,
  updateCompanySettings,
} from '#/features/settings/company-settings.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { AuditLogRepository } from '#/features/audit/audit-service.ts'
import type {
  CompanySettings,
  CompanySettingsRepository,
} from '#/features/settings/company-settings.ts'

/** One level deep, so the activity log names the prefix that changed. */
function flatten({ prefixes, ...rest }: CompanySettings) {
  return {
    ...rest,
    ...Object.fromEntries(
      numberedDocuments.map((name) => [`prefix_${name}`, prefixes[name]]),
    ),
  } as Record<string, string | number | boolean>
}

export const createSettingsRouter = (
  repository: CompanySettingsRepository,
  audit: AuditLogRepository,
) =>
  ({
    get: capabilityProcedure('view')
      .input(z.object({ companyId: z.string().uuid() }))
      .query(({ input }) => repository.find(input.companyId)),
    update: capabilityProcedure('manage_company')
      .input(
        z.object({
          companyId: z.string().uuid(),
          patch: companySettingsPatchSchema,
        }),
      )
      .mutation(async ({ ctx, input }) => {
        const { before, after } = await updateCompanySettings(
          repository,
          input.companyId,
          input.patch,
        )
        const next = flatten(after)
        await recordMasterEvent(audit, {
          companyId: input.companyId,
          actorUserId: ctx.userId,
          action: 'company.settings_updated',
          entityType: 'company',
          entityId: input.companyId,
          label: 'Settings',
          changes: diffFields(flatten(before), next, Object.keys(next)),
        })
        return after
      }),
  }) satisfies TRPCRouterRecord
