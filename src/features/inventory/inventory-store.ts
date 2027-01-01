import { and, eq, inArray, sql } from 'drizzle-orm'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'

import type { AppDatabase } from '#/db/client.ts'
import { ItemInUseError } from '#/features/inventory/item-service.ts'

import type {
  ItemRecord,
  ItemRepository,
} from '#/features/inventory/item-service.ts'
import type {
  StockBalanceRepository,
  StockMovementRecord,
  StockMovementRepository,
  StockMovementType,
  StockMovementDirection,
} from '#/features/inventory/stock-movement-service.ts'

function isForeignKeyViolation(error: unknown): boolean {
  if (typeof error !== 'object' || error === null) return false
  if ('code' in error && error.code === '23503') return true
  return 'cause' in error && isForeignKeyViolation(error.cause)
}

export class InMemoryItemRepository implements ItemRepository {
  private readonly items: Array<ItemRecord> = []

  async create(item: ItemRecord) {
    this.items.push(item)
    return item
  }

  async update(item: ItemRecord) {
    const index = this.items.findIndex((entry) => entry.id === item.id)
    if (index === -1) {
      throw new Error(`Item not found: ${item.id}`)
    }
    this.items[index] = item
    return item
  }

  async delete(companyId: string, itemId: string) {
    const index = this.items.findIndex(
      (item) => item.id === itemId && item.companyId === companyId,
    )
    if (index !== -1) this.items.splice(index, 1)
  }

  async findById(id: string) {
    return this.items.find((item) => item.id === id) ?? null
  }

  async listByCompanyId(companyId: string) {
    return this.items.filter((item) => item.companyId === companyId)
  }
}

export class InMemoryStockStore
  implements StockMovementRepository, StockBalanceRepository
{
  private readonly movements: Array<StockMovementRecord> = []
  private readonly balances = new Map<
    string,
    { quantity: string; value: string }
  >()

  private key(companyId: string, itemId: string) {
    return `${companyId}:${itemId}`
  }

  async createMovement(movement: StockMovementRecord) {
    this.movements.push(movement)
    return movement
  }

  async createMovements(movements: Array<StockMovementRecord>) {
    this.movements.push(...movements)
    return movements
  }

  async listByCompanyId(companyId: string) {
    return this.movements.filter((movement) => movement.companyId === companyId)
  }

  async listByItemIds(companyId: string, itemIds: Array<string>) {
    return this.movements.filter(
      (movement) =>
        movement.companyId === companyId && itemIds.includes(movement.itemId),
    )
  }

  async listByReference(
    companyId: string,
    referenceType: string,
    referenceId: string,
  ) {
    return this.movements.filter(
      (movement) =>
        movement.companyId === companyId &&
        movement.referenceType === referenceType &&
        movement.referenceId === referenceId,
    )
  }

  async getBalance(companyId: string, itemId: string) {
    return this.balances.get(this.key(companyId, itemId))?.quantity ?? '0'
  }

  async getValue(companyId: string, itemId: string) {
    return this.balances.get(this.key(companyId, itemId))?.value ?? '0.00'
  }

  async getBalances(companyId: string, itemIds: Array<string>) {
    const found = new Map<string, { quantity: string; value: string }>()
    for (const itemId of itemIds) {
      const balance = this.balances.get(this.key(companyId, itemId))
      if (balance) found.set(itemId, { ...balance })
    }
    return found
  }

  async setBalance(
    companyId: string,
    itemId: string,
    quantity: string,
    value: string,
  ) {
    this.balances.set(this.key(companyId, itemId), { quantity, value })
  }

  async setBalances(
    companyId: string,
    balances: Array<{ itemId: string; quantity: string; value: string }>,
  ) {
    for (const { itemId, quantity, value } of balances) {
      this.balances.set(this.key(companyId, itemId), { quantity, value })
    }
  }

  async listBalancesByCompany(companyId: string) {
    return [...this.balances.entries()]
      .filter(([key]) => key.startsWith(`${companyId}:`))
      .map(([key, balance]) => ({
        companyId,
        itemId: key.slice(companyId.length + 1),
        ...balance,
      }))
  }
}

type ItemRow = typeof schema.items.$inferSelect
type StockMovementRow = typeof schema.stockMovements.$inferSelect

function mapRowToItemRecord(row: ItemRow): ItemRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    name: row.name,
    alias: row.alias,
    barcode: row.barcode,
    itemGroup: row.itemGroup,
    hsnCode: row.hsnCode,
    gstRate: row.gstRate,
    baseUnit: row.baseUnit,
    alternateUnit: row.alternateUnit,
    conversionFactor: row.conversionFactor,
    mrp: row.mrp,
    reorderLevel: row.reorderLevel,
    purchaseRate: row.purchaseRate,
    saleRate: row.saleRate,
    tracksInventory: row.tracksInventory,
    tracksImei: row.tracksImei,
    tracksBatch: row.tracksBatch,
    saleRateInclusive: row.saleRateInclusive,
    wholesaleRate: row.wholesaleRate,
    wholesaleMinQuantity: row.wholesaleMinQuantity,
    saleDiscountPercent: row.saleDiscountPercent,
    location: row.location,
    description: row.description,
    photoKey: row.photoKey,
    isActive: row.isActive,
    createdAt: row.createdAt,
  }
}

function mapRowToStockMovementRecord(
  row: StockMovementRow,
): StockMovementRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    itemId: row.itemId,
    movementType: row.movementType as StockMovementType,
    direction: row.direction as StockMovementDirection,
    quantity: row.quantity,
    unit: row.unit,
    referenceType: row.referenceType,
    referenceId: row.referenceId,
    occurredOn: row.occurredOn,
    godownName: row.godownName ?? null,
    batchNo: row.batchNo,
    expiryDate: row.expiryDate,
    value: row.value ?? '0.00',
    createdAt: row.createdAt,
  }
}

export class DrizzleItemRepository implements ItemRepository {
  constructor(private readonly database: AppDatabase) {}

  async create(item: ItemRecord) {
    const [createdItem] = await this.database
      .insert(schema.items)
      .values({
        id: item.id,
        companyId: item.companyId,
        name: item.name,
        alias: item.alias,
        barcode: item.barcode ?? '',
        itemGroup: item.itemGroup,
        hsnCode: item.hsnCode,
        gstRate: item.gstRate,
        baseUnit: item.baseUnit,
        alternateUnit: item.alternateUnit,
        conversionFactor: item.conversionFactor,
        mrp: item.mrp,
        reorderLevel: item.reorderLevel,
        purchaseRate: item.purchaseRate,
        saleRate: item.saleRate,
        tracksInventory: item.tracksInventory,
        tracksImei: item.tracksImei ?? false,
        tracksBatch: item.tracksBatch ?? false,
        saleRateInclusive: item.saleRateInclusive,
        wholesaleRate: item.wholesaleRate,
        wholesaleMinQuantity: item.wholesaleMinQuantity,
        saleDiscountPercent: item.saleDiscountPercent,
        location: item.location,
        description: item.description,
        photoKey: item.photoKey ?? '',
        isActive: item.isActive,
        createdAt: item.createdAt,
      })
      .returning()

    return mapRowToItemRecord(createdItem)
  }

  async update(item: ItemRecord) {
    const [updatedItem] = await this.database
      .update(schema.items)
      .set({
        name: item.name,
        alias: item.alias,
        barcode: item.barcode ?? '',
        itemGroup: item.itemGroup,
        hsnCode: item.hsnCode,
        gstRate: item.gstRate,
        baseUnit: item.baseUnit,
        alternateUnit: item.alternateUnit,
        conversionFactor: item.conversionFactor,
        mrp: item.mrp,
        reorderLevel: item.reorderLevel,
        purchaseRate: item.purchaseRate,
        saleRate: item.saleRate,
        tracksInventory: item.tracksInventory,
        tracksImei: item.tracksImei ?? false,
        tracksBatch: item.tracksBatch ?? false,
        saleRateInclusive: item.saleRateInclusive,
        wholesaleRate: item.wholesaleRate,
        wholesaleMinQuantity: item.wholesaleMinQuantity,
        saleDiscountPercent: item.saleDiscountPercent,
        location: item.location,
        description: item.description,
        photoKey: item.photoKey ?? '',
        isActive: item.isActive,
      })
      .where(
        and(
          eq(schema.items.id, item.id),
          eq(schema.items.companyId, item.companyId),
        ),
      )
      .returning()

    return mapRowToItemRecord(updatedItem)
  }

  async delete(companyId: string, itemId: string) {
    // One statement, so price list rates go only if the item goes. The foreign
    // keys on bill, order and stock lines reject an item that is still used.
    try {
      await this.database.execute(sql`
        with target as (
          select id from items
          where id = ${itemId} and company_id = ${companyId}
        ), rates as (
          delete from price_list_items
          where item_id in (select id from target)
        )
        delete from items where id in (select id from target)
      `)
    } catch (error) {
      if (isForeignKeyViolation(error)) {
        throw new ItemInUseError(
          'This item is on a bill, order or quotation, so it cannot be deleted.',
        )
      }
      throw error
    }
  }

  async findById(id: string) {
    const items = await this.database
      .select()
      .from(schema.items)
      .where(eq(schema.items.id, id))
      .limit(1)

    if (items.length === 0) {
      return null
    }

    return mapRowToItemRecord(items[0])
  }

  async listByCompanyId(companyId: string) {
    const items = await this.database
      .select()
      .from(schema.items)
      .where(eq(schema.items.companyId, companyId))

    return items.map(mapRowToItemRecord)
  }
}

export class DrizzleStockStore
  implements StockMovementRepository, StockBalanceRepository
{
  constructor(private readonly database: AppDatabase) {}

  async createMovement(movement: StockMovementRecord) {
    const [created] = await this.createMovements([movement])
    return created
  }

  async createMovements(movements: Array<StockMovementRecord>) {
    const rows = await this.database
      .insert(schema.stockMovements)
      .values(
        movements.map((movement) => ({
          id: movement.id,
          companyId: movement.companyId,
          itemId: movement.itemId,
          godownName: movement.godownName,
          batchNo: movement.batchNo ?? '',
          expiryDate: movement.expiryDate ?? '',
          movementType: movement.movementType,
          direction: movement.direction,
          quantity: movement.quantity,
          unit: movement.unit,
          referenceType: movement.referenceType,
          referenceId: movement.referenceId,
          occurredOn: movement.occurredOn,
          value: movement.value,
          createdAt: movement.createdAt,
        })),
      )
      .returning()

    return rows.map(mapRowToStockMovementRecord)
  }

  async listByCompanyId(companyId: string) {
    const movements = await this.database
      .select()
      .from(schema.stockMovements)
      .where(eq(schema.stockMovements.companyId, companyId))

    return movements.map(mapRowToStockMovementRecord)
  }

  async listByItemIds(companyId: string, itemIds: Array<string>) {
    const movements = await this.database
      .select()
      .from(schema.stockMovements)
      .where(
        and(
          eq(schema.stockMovements.companyId, companyId),
          inArray(schema.stockMovements.itemId, itemIds),
        ),
      )

    return movements.map(mapRowToStockMovementRecord)
  }

  async listByReference(
    companyId: string,
    referenceType: string,
    referenceId: string,
  ) {
    const movements = await this.database
      .select()
      .from(schema.stockMovements)
      .where(
        and(
          eq(schema.stockMovements.companyId, companyId),
          eq(schema.stockMovements.referenceType, referenceType),
          eq(schema.stockMovements.referenceId, referenceId),
        ),
      )
      .orderBy(schema.stockMovements.createdAt)

    return movements.map(mapRowToStockMovementRecord)
  }

  // Row-locked: inside a posting transaction a concurrent sale of the same
  // item waits here instead of overwriting this one's quantity and value.
  private async findBalance(companyId: string, itemId: string) {
    const balances = await this.database
      .select()
      .from(schema.stockBalances)
      .where(
        and(
          eq(schema.stockBalances.companyId, companyId),
          eq(schema.stockBalances.itemId, itemId),
        ),
      )
      .limit(1)
      .for('update')

    return balances.at(0)
  }

  async getBalance(companyId: string, itemId: string) {
    return (await this.findBalance(companyId, itemId))?.quantity ?? '0'
  }

  async getValue(companyId: string, itemId: string) {
    return (await this.findBalance(companyId, itemId))?.value ?? '0.00'
  }

  /** Row-locks every requested balance in one query (see findBalance). */
  async getBalances(companyId: string, itemIds: Array<string>) {
    const rows = await this.database
      .select({
        itemId: schema.stockBalances.itemId,
        quantity: schema.stockBalances.quantity,
        value: schema.stockBalances.value,
      })
      .from(schema.stockBalances)
      .where(
        and(
          eq(schema.stockBalances.companyId, companyId),
          inArray(schema.stockBalances.itemId, itemIds),
        ),
      )
      .for('update')

    return new Map(
      rows.map((row) => [
        row.itemId,
        { quantity: row.quantity, value: row.value ?? '0.00' },
      ]),
    )
  }

  async setBalance(
    companyId: string,
    itemId: string,
    quantity: string,
    value: string,
  ) {
    await this.setBalances(companyId, [{ itemId, quantity, value }])
  }

  async setBalances(
    companyId: string,
    balances: Array<{ itemId: string; quantity: string; value: string }>,
  ) {
    const now = new Date()
    await this.database
      .insert(schema.stockBalances)
      .values(
        balances.map((balance) => ({
          companyId,
          itemId: balance.itemId,
          quantity: balance.quantity,
          value: balance.value,
          updatedAt: now,
        })),
      )
      .onConflictDoUpdate({
        target: [schema.stockBalances.companyId, schema.stockBalances.itemId],
        set: {
          quantity: sql`excluded.quantity`,
          value: sql`excluded.value`,
          updatedAt: now,
        },
      })
  }

  async listBalancesByCompany(companyId: string) {
    const balances = await this.database
      .select()
      .from(schema.stockBalances)
      .where(eq(schema.stockBalances.companyId, companyId))

    return balances.map((balance) => ({
      companyId: balance.companyId,
      itemId: balance.itemId,
      quantity: balance.quantity,
      value: balance.value ?? '0.00',
    }))
  }
}

export function createItemRepository(): ItemRepository {
  const database = getDb()
  if (!database) {
    return new InMemoryItemRepository()
  }

  return new DrizzleItemRepository(database)
}

export function createStockStore(): StockMovementRepository &
  StockBalanceRepository {
  const database = getDb()
  if (!database) {
    return new InMemoryStockStore()
  }

  return new DrizzleStockStore(database)
}

export const itemRepository = createItemRepository()
export const stockStore = createStockStore()
