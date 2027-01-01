import { z } from 'zod'

import { recordMasterEvent } from '#/features/audit/audit-service.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'
import { assertImage, base64ToBytes, bytesToDataUrl } from '#/lib/file-type.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { AuditLogRepository } from '#/features/audit/audit-service.ts'
import type { CompanyRepository } from '#/features/companies/company-service.ts'

/**
 * Small enough to live on the company row, so every print view, PDF and shared
 * invoice link has it without a second, separately guarded download.
 */
const MAX_SIGNATURE_BYTES = 200 * 1024

export const createSignatureRouter = (
  companies: CompanyRepository,
  audit: AuditLogRepository,
) => {
  async function save(companyId: string, userId: string, image: string) {
    const company = await companies.setSignatureImage(companyId, image)
    if (!company) return
    await recordMasterEvent(audit, {
      companyId,
      actorUserId: userId,
      action: 'company.profile_updated',
      entityType: 'company',
      entityId: companyId,
      label: company.tradeName,
    })
  }

  return {
    set: capabilityProcedure('manage_company')
      .input(
        z.object({
          companyId: z.string().uuid(),
          contentBase64: z.string().min(1).max(300_000),
        }),
      )
      .mutation(({ ctx, input }) => {
        const body = base64ToBytes(input.contentBase64)
        const type = assertImage(body, MAX_SIGNATURE_BYTES)
        return save(input.companyId, ctx.userId, bytesToDataUrl(body, type))
      }),
    remove: capabilityProcedure('manage_company')
      .input(z.object({ companyId: z.string().uuid() }))
      .mutation(({ ctx, input }) => save(input.companyId, ctx.userId, '')),
  } satisfies TRPCRouterRecord
}
