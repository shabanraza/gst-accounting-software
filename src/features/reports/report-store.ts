import { getDb } from '#/db/client.ts'
import { InMemoryReportRepository } from '#/features/reports/report-sources.ts'
import { DrizzleReportRepository } from '#/features/reports/report-sql.ts'

import type { ReportRepository } from '#/features/reports/report-engine.ts'
import type { ReportRepositories } from '#/features/reports/report-sources.ts'

export function createReportRepository(
  repositories: ReportRepositories,
): ReportRepository {
  const database = getDb()
  return database
    ? new DrizzleReportRepository(database)
    : new InMemoryReportRepository(repositories)
}
