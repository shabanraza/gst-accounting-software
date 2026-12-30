import { and, eq, sql } from 'drizzle-orm'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'

import type { AppDatabase } from '#/db/client.ts'
import type {
  DocumentSequenceRepository,
  DocumentSequenceScope,
} from '#/features/documents/document-sequence-service.ts'

function scopeKey(scope: DocumentSequenceScope) {
  return [
    scope.companyId,
    scope.financialYearId,
    scope.voucherType,
    scope.series,
  ].join('|')
}

export class InMemoryDocumentSequenceRepository implements DocumentSequenceRepository {
  private nextNumbers = new Map<string, number>()

  async listSeries(companyId: string, voucherType: string) {
    const found = new Set<string>()
    for (const key of this.nextNumbers.keys()) {
      const [company, , type, series] = key.split('|')
      if (company === companyId && type === voucherType) {
        found.add(series)
      }
    }
    return [...found].sort()
  }

  async allocateNext(
    scope: DocumentSequenceScope & { restartsYearly?: boolean },
  ) {
    const key = scopeKey(scope)
    const sameSeries = [scope.companyId, scope.voucherType, scope.series]
    let value = 1
    for (const [otherKey, next] of this.nextNumbers) {
      const [company, year, type, series] = otherKey.split('|')
      if (scope.restartsYearly && year !== scope.financialYearId) continue
      if ([company, type, series].join('|') === sameSeries.join('|')) {
        value = Math.max(value, next)
      }
    }
    this.nextNumbers.set(key, value + 1)
    return value
  }
}

export class DrizzleDocumentSequenceRepository implements DocumentSequenceRepository {
  constructor(private readonly database: AppDatabase) {}

  async listSeries(companyId: string, voucherType: string) {
    const rows = await this.database
      .selectDistinct({ series: schema.documentSequences.series })
      .from(schema.documentSequences)
      .where(
        and(
          eq(schema.documentSequences.companyId, companyId),
          eq(schema.documentSequences.voucherType, voucherType),
        ),
      )
    return rows.map((row) => row.series).sort()
  }

  /**
   * One upsert statement: Postgres row-locks the scope row, so concurrent
   * callers each get a distinct number (no SELECT-then-UPDATE race).
   * Most numbers are unique per company, so a new financial year carries on from
   * the highest number any year has reached in the series.
   */
  async allocateNext(
    scope: DocumentSequenceScope & { restartsYearly?: boolean },
  ) {
    const now = new Date()
    const highest = sql`(select coalesce(max(other.next_number), 1) from document_sequences other where other.company_id = ${scope.companyId} and other.voucher_type = ${scope.voucherType} and other.series = ${scope.series}${scope.restartsYearly ? sql` and other.financial_year_id = ${scope.financialYearId}` : sql``})`
    const [row] = await this.database
      .insert(schema.documentSequences)
      .values({
        companyId: scope.companyId,
        financialYearId: scope.financialYearId,
        voucherType: scope.voucherType,
        series: scope.series,
        nextNumber: sql`${highest} + 1`,
        updatedAt: now,
      })
      .onConflictDoUpdate({
        target: [
          schema.documentSequences.companyId,
          schema.documentSequences.financialYearId,
          schema.documentSequences.voucherType,
          schema.documentSequences.series,
        ],
        set: {
          nextNumber: sql`greatest("document_sequences"."next_number", ${highest}) + 1`,
          updatedAt: now,
        },
      })
      .returning({ nextNumber: schema.documentSequences.nextNumber })

    return row.nextNumber - 1
  }
}

export function createDocumentSequenceRepository(): DocumentSequenceRepository {
  const database = getDb()
  if (!database) {
    return new InMemoryDocumentSequenceRepository()
  }

  return new DrizzleDocumentSequenceRepository(database)
}

export const documentSequenceRepository = createDocumentSequenceRepository()
