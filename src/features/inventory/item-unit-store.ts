import { and, asc, eq, inArray, or } from 'drizzle-orm'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'

import type { AppDatabase } from '#/db/client.ts'
import type {
  ItemUnitRecord,
  ItemUnitRepository,
  ItemUnitStatus,
} from '#/features/inventory/item-unit-service.ts'

export class InMemoryItemUnitRepository implements ItemUnitRepository {
  private rows: Array<ItemUnitRecord> = []

  async createMany(units: Array<ItemUnitRecord>) {
    this.rows.push(...units.map((unit) => ({ ...unit })))
  }

  async listByCompanyId(companyId: string) {
    return this.rows
      .filter((row) => row.companyId === companyId)
      .map((row) => ({ ...row }))
  }

  async findByImeis(companyId: string, imeis: Array<string>) {
    return this.rows.filter(
      (row) =>
        row.companyId === companyId &&
        (imeis.includes(row.imei1) || imeis.includes(row.imei2)),
    )
  }

  async transition(
    companyId: string,
    ids: Array<string>,
    from: ItemUnitStatus,
    to: { status: ItemUnitStatus; salesInvoiceId: string | null },
  ) {
    let changed = 0
    this.rows = this.rows.map((row) => {
      if (
        row.companyId !== companyId ||
        !ids.includes(row.id) ||
        row.status !== from
      ) {
        return row
      }
      changed += 1
      return { ...row, ...to }
    })
    return changed
  }

  async removeInStock(companyId: string, ids: Array<string>) {
    const before = this.rows.length
    this.rows = this.rows.filter(
      (row) =>
        row.companyId !== companyId ||
        !ids.includes(row.id) ||
        row.status !== 'in_stock',
    )
    return before - this.rows.length
  }

  async renumber(
    companyId: string,
    id: string,
    numbers: { imei1: string; imei2: string },
  ) {
    const row = this.rows.find(
      (entry) =>
        entry.companyId === companyId &&
        entry.id === id &&
        entry.status === 'in_stock',
    )
    if (!row) return 0
    this.rows = this.rows.map((entry) =>
      entry === row ? { ...entry, ...numbers } : entry,
    )
    return 1
  }
}

export class DrizzleItemUnitRepository implements ItemUnitRepository {
  constructor(private readonly database: AppDatabase) {}

  async createMany(units: Array<ItemUnitRecord>) {
    if (units.length === 0) return
    await this.database.insert(schema.itemUnits).values(units)
  }

  async listByCompanyId(companyId: string) {
    const rows = await this.database
      .select()
      .from(schema.itemUnits)
      .where(eq(schema.itemUnits.companyId, companyId))
      .orderBy(asc(schema.itemUnits.createdAt))
    return rows as Array<ItemUnitRecord>
  }

  async findByImeis(companyId: string, imeis: Array<string>) {
    const numbers = imeis.filter(Boolean)
    if (numbers.length === 0) return []
    const rows = await this.database
      .select()
      .from(schema.itemUnits)
      .where(
        and(
          eq(schema.itemUnits.companyId, companyId),
          or(
            inArray(schema.itemUnits.imei1, numbers),
            inArray(schema.itemUnits.imei2, numbers),
          ),
        ),
      )
    return rows as Array<ItemUnitRecord>
  }

  async transition(
    companyId: string,
    ids: Array<string>,
    from: ItemUnitStatus,
    to: { status: ItemUnitStatus; salesInvoiceId: string | null },
  ) {
    if (ids.length === 0) return 0
    const changed = await this.database
      .update(schema.itemUnits)
      .set(to)
      .where(
        and(
          eq(schema.itemUnits.companyId, companyId),
          inArray(schema.itemUnits.id, ids),
          eq(schema.itemUnits.status, from),
        ),
      )
      .returning({ id: schema.itemUnits.id })
    return changed.length
  }

  async removeInStock(companyId: string, ids: Array<string>) {
    if (ids.length === 0) return 0
    const removed = await this.database
      .delete(schema.itemUnits)
      .where(
        and(
          eq(schema.itemUnits.companyId, companyId),
          inArray(schema.itemUnits.id, ids),
          eq(schema.itemUnits.status, 'in_stock'),
        ),
      )
      .returning({ id: schema.itemUnits.id })
    return removed.length
  }

  async renumber(
    companyId: string,
    id: string,
    numbers: { imei1: string; imei2: string },
  ) {
    const changed = await this.database
      .update(schema.itemUnits)
      .set({ imei1: numbers.imei1, imei2: numbers.imei2 })
      .where(
        and(
          eq(schema.itemUnits.companyId, companyId),
          eq(schema.itemUnits.id, id),
          eq(schema.itemUnits.status, 'in_stock'),
        ),
      )
      .returning({ id: schema.itemUnits.id })
    return changed.length
  }
}

export function createItemUnitRepository(): ItemUnitRepository {
  const database = getDb()
  return database
    ? new DrizzleItemUnitRepository(database)
    : new InMemoryItemUnitRepository()
}

export const itemUnitRepository = createItemUnitRepository()
