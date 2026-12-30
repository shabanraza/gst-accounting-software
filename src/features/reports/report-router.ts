import { z } from 'zod'

import { MAX_REPORT_LIMIT } from '#/features/reports/report-engine.ts'
import { REPORT_IDS } from '#/features/reports/report-specs.ts'
import { capabilityProcedure } from '#/integrations/trpc/company-procedures.ts'

import type { TRPCRouterRecord } from '@trpc/server'
import type { ReportRepository } from '#/features/reports/report-engine.ts'

const inputSchema = z
  .object({
    companyId: z.string().uuid(),
    report: z.enum(REPORT_IDS),
    from: z.string().date().optional(),
    to: z.string().date().optional(),
    partyId: z.string().uuid().optional(),
    itemId: z.string().uuid().optional(),
    category: z.string().max(200).optional(),
    kind: z.string().max(40).optional(),
    accountId: z.string().uuid().optional(),
    search: z.string().max(200).optional(),
    sort: z.string().max(40).optional(),
    dir: z.enum(['asc', 'desc']).optional(),
    offset: z.number().int().min(0).optional(),
    limit: z.number().int().min(1).max(MAX_REPORT_LIMIT).optional(),
  })
  .refine((input) => !input.from || !input.to || input.from <= input.to, {
    message: 'The period must end on or after its start date',
    path: ['to'],
  })

export const createReportCentreRouter = (repository: ReportRepository) =>
  ({
    run: capabilityProcedure('view_reports')
      .input(inputSchema)
      .query(({ input }) => repository.run(input)),
  }) satisfies TRPCRouterRecord
