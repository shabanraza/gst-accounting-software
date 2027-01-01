import { and, desc, eq } from 'drizzle-orm'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'

import type { AppDatabase } from '#/db/client.ts'
import type {
  VoucherDraftForm,
  VoucherDraftKind,
  VoucherDraftRecord,
  VoucherDraftRepository,
} from '#/features/drafts/voucher-draft-service.ts'

export class InMemoryVoucherDraftRepository implements VoucherDraftRepository {
  private readonly drafts = new Map<string, VoucherDraftRecord>()

  async list(companyId: string, kind: VoucherDraftKind) {
    return [...this.drafts.values()]
      .filter((draft) => draft.companyId === companyId && draft.kind === kind)
      .sort((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime())
  }

  async find(companyId: string, id: string) {
    const draft = this.drafts.get(id)
    return draft?.companyId === companyId ? draft : null
  }

  async save(draft: VoucherDraftRecord) {
    const existing = this.drafts.get(draft.id)
    if (
      existing &&
      (existing.companyId !== draft.companyId || existing.kind !== draft.kind)
    ) {
      return null
    }
    const saved = {
      ...draft,
      createdAt: existing?.createdAt ?? draft.createdAt,
    }
    this.drafts.set(draft.id, saved)
    return saved
  }

  async remove(companyId: string, id: string, kind: VoucherDraftKind) {
    const draft = this.drafts.get(id)
    if (draft?.companyId !== companyId || draft.kind !== kind) return false
    return this.drafts.delete(id)
  }
}

function toRecord(
  row: typeof schema.voucherDrafts.$inferSelect,
): VoucherDraftRecord {
  return {
    ...row,
    kind: row.kind as VoucherDraftKind,
    form: row.form as VoucherDraftForm,
  }
}

export class DrizzleVoucherDraftRepository implements VoucherDraftRepository {
  constructor(private readonly database: AppDatabase) {}

  async list(companyId: string, kind: VoucherDraftKind) {
    const rows = await this.database
      .select()
      .from(schema.voucherDrafts)
      .where(
        and(
          eq(schema.voucherDrafts.companyId, companyId),
          eq(schema.voucherDrafts.kind, kind),
        ),
      )
      .orderBy(desc(schema.voucherDrafts.updatedAt))
      .limit(200)
    return rows.map(toRecord)
  }

  async find(companyId: string, id: string) {
    const rows = await this.database
      .select()
      .from(schema.voucherDrafts)
      .where(
        and(
          eq(schema.voucherDrafts.companyId, companyId),
          eq(schema.voucherDrafts.id, id),
        ),
      )
      .limit(1)
    const row = rows.at(0)
    return row ? toRecord(row) : null
  }

  async save(draft: VoucherDraftRecord) {
    const rows = await this.database
      .insert(schema.voucherDrafts)
      .values(draft)
      .onConflictDoUpdate({
        target: schema.voucherDrafts.id,
        set: {
          partyName: draft.partyName,
          totalAmount: draft.totalAmount,
          form: draft.form,
          updatedAt: draft.updatedAt,
        },
        // Never rewrites another company's draft.
        setWhere: and(
          eq(schema.voucherDrafts.companyId, draft.companyId),
          eq(schema.voucherDrafts.kind, draft.kind),
        ),
      })
      .returning()
    const row = rows.at(0)
    return row ? toRecord(row) : null
  }

  async remove(companyId: string, id: string, kind: VoucherDraftKind) {
    const rows = await this.database
      .delete(schema.voucherDrafts)
      .where(
        and(
          eq(schema.voucherDrafts.companyId, companyId),
          eq(schema.voucherDrafts.id, id),
          eq(schema.voucherDrafts.kind, kind),
        ),
      )
      .returning({ id: schema.voucherDrafts.id })
    return rows.length > 0
  }
}

export function createVoucherDraftRepository(): VoucherDraftRepository {
  const database = getDb()
  return database
    ? new DrizzleVoucherDraftRepository(database)
    : new InMemoryVoucherDraftRepository()
}

export const voucherDraftRepository = createVoucherDraftRepository()
