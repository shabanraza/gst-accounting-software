import {
  generateInStoreEan13,
  normalizeBarcode,
} from '#/features/inventory/barcode.ts'
import { DomainError } from '#/lib/domain-error.ts'

export type CreateItemInput = {
  companyId: string
  name: string
  alias?: string
  /** EAN-13 (a 12-digit UPC-A is stored as EAN-13). Blank for none. */
  barcode?: string
  itemGroup?: string
  hsnCode: string
  gstRate: string
  baseUnit: string
  alternateUnit?: string
  conversionFactor?: string
  mrp?: string
  reorderLevel?: string
  purchaseRate: string
  saleRate: string
  tracksInventory: boolean
  /** Each piece is a handset with its own IMEI. Stock items only. */
  tracksImei?: boolean
  tracksBatch?: boolean
  /** The sale and wholesale rates already include GST. */
  saleRateInclusive?: boolean
  wholesaleRate?: string
  /** Quantity anyone gets the wholesale rate from; 0 for wholesale customers only. */
  wholesaleMinQuantity?: string
  saleDiscountPercent?: string
  location?: string
  description?: string
  /** Missing means active. */
  isActive?: boolean
}

export type UpdateItemInput = CreateItemInput & {
  itemId: string
}

type SellingFields = Required<
  Pick<
    CreateItemInput,
    | 'saleRateInclusive'
    | 'wholesaleRate'
    | 'wholesaleMinQuantity'
    | 'saleDiscountPercent'
    | 'location'
    | 'description'
    | 'isActive'
  >
>

export type ItemRecord = CreateItemInput & {
  id: string
  /** Changed only through the photo upload. */
  photoKey?: string
  alias: string
  itemGroup: string
  alternateUnit: string
  conversionFactor: string
  mrp: string
  reorderLevel: string
  createdAt: Date
}

export interface ItemRepository {
  create: (item: ItemRecord) => Promise<ItemRecord>
  update: (item: ItemRecord) => Promise<ItemRecord>
  findById: (id: string) => Promise<ItemRecord | null>
  listByCompanyId: (companyId: string) => Promise<Array<ItemRecord>>
  delete: (companyId: string, itemId: string) => Promise<void>
}

export class ItemNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Item not found: ${id}`)
    this.name = 'ItemNotFoundError'
  }
}

export class ItemInUseError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'ItemInUseError'
  }
}

export class InvalidItemError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidItemError'
  }
}

function normalizeName(name: string) {
  return name.trim().replace(/\s+/g, ' ')
}

/** Item names are unique per company (`items_company_name_idx`). */
async function assertNameAvailable(
  repository: ItemRepository,
  companyId: string,
  name: string,
  itemId?: string,
) {
  const items = await repository.listByCompanyId(companyId)
  if (items.some((item) => item.name === name && item.id !== itemId)) {
    throw new InvalidItemError('An item with this name already exists.')
  }
}

/** The newer fields; one an older client leaves out keeps its saved value. */
function resolveSellingFields(
  input: CreateItemInput,
  existing?: ItemRecord,
): SellingFields {
  const wholesaleRate =
    (input.wholesaleRate ?? existing?.wholesaleRate)?.trim() || '0.00'
  const wholesaleMinQuantity =
    (input.wholesaleMinQuantity ?? existing?.wholesaleMinQuantity)?.trim() ||
    '0'
  const saleDiscountPercent =
    (input.saleDiscountPercent ?? existing?.saleDiscountPercent)?.trim() || '0'
  if (Number(saleDiscountPercent) > 100) {
    throw new InvalidItemError('Sale discount cannot be more than 100%.')
  }
  return {
    saleRateInclusive:
      input.saleRateInclusive ?? existing?.saleRateInclusive ?? false,
    wholesaleRate,
    wholesaleMinQuantity,
    saleDiscountPercent,
    location: (input.location ?? existing?.location)?.trim() ?? '',
    description: (input.description ?? existing?.description)?.trim() ?? '',
    isActive: input.isActive ?? existing?.isActive ?? true,
  }
}

async function resolveBarcode(
  repository: ItemRepository,
  companyId: string,
  raw: string | undefined,
  itemId?: string,
) {
  const barcode = normalizeBarcode(raw)
  if (barcode === null) {
    throw new InvalidItemError(
      'Barcode must be a 13-digit EAN or 12-digit UPC with a valid check digit',
    )
  }
  if (!barcode) return ''

  const items = await repository.listByCompanyId(companyId)
  const owner = items.find(
    (item) => item.barcode === barcode && item.id !== itemId,
  )
  if (owner) {
    throw new InvalidItemError(
      `Barcode ${barcode} is already used by ${owner.name}`,
    )
  }
  return barcode
}

const IMEI_AND_BATCH = 'An item is tracked by IMEI or by batch, not both.'

export async function createItem(
  repository: ItemRepository,
  input: CreateItemInput,
): Promise<ItemRecord> {
  const name = normalizeName(input.name)

  if (!name) {
    throw new InvalidItemError('Item name is required')
  }

  if (!input.hsnCode.trim()) {
    throw new InvalidItemError('HSN/SAC code is required')
  }

  await assertNameAvailable(repository, input.companyId, name)

  const barcode = await resolveBarcode(
    repository,
    input.companyId,
    input.barcode,
  )

  if (input.tracksImei && input.tracksBatch) {
    throw new InvalidItemError(IMEI_AND_BATCH)
  }

  return repository.create({
    ...input,
    ...resolveSellingFields(input),
    name,
    alias: input.alias?.trim() ?? '',
    barcode,
    itemGroup: input.itemGroup?.trim() ?? '',
    hsnCode: input.hsnCode.trim(),
    gstRate: input.gstRate,
    alternateUnit: input.alternateUnit?.trim() ?? '',
    conversionFactor: input.conversionFactor?.trim() || '1',
    mrp: input.mrp?.trim() || '0.00',
    reorderLevel: input.reorderLevel?.trim() || '0',
    purchaseRate: input.purchaseRate,
    saleRate: input.saleRate,
    tracksImei: input.tracksInventory && (input.tracksImei ?? false),
    tracksBatch: input.tracksInventory && (input.tracksBatch ?? false),
    id: crypto.randomUUID(),
    createdAt: new Date(),
  })
}

export async function updateItem(
  repository: ItemRepository,
  input: UpdateItemInput,
  state: { hasStock?: boolean; hasBatchStock?: boolean } = {},
): Promise<ItemRecord> {
  const existing = await repository.findById(input.itemId)

  if (!existing || existing.companyId !== input.companyId) {
    throw new ItemNotFoundError(input.itemId)
  }

  const name = normalizeName(input.name)

  if (!name) {
    throw new InvalidItemError('Item name is required')
  }

  if (!input.hsnCode.trim()) {
    throw new InvalidItemError('HSN/SAC code is required')
  }

  await assertNameAvailable(repository, input.companyId, name, existing.id)

  const barcode =
    input.barcode === undefined
      ? (existing.barcode ?? '')
      : await resolveBarcode(
          repository,
          input.companyId,
          input.barcode,
          existing.id,
        )

  const tracksImei =
    input.tracksInventory && (input.tracksImei ?? existing.tracksImei ?? false)
  if (tracksImei && (input.tracksBatch ?? existing.tracksBatch)) {
    throw new InvalidItemError(IMEI_AND_BATCH)
  }
  // Stock already on hand has no IMEI records, or would lose them.
  if (tracksImei !== (existing.tracksImei ?? false) && state.hasStock) {
    throw new InvalidItemError(
      'IMEI tracking can be changed only while this item has no stock.',
    )
  }

  // Batch figures would go stale while bills stopped recording them.
  if (
    existing.tracksBatch &&
    input.tracksBatch === false &&
    state.hasBatchStock
  ) {
    throw new InvalidItemError(
      'Batch tracking can be turned off once no batch has stock left.',
    )
  }

  return repository.update({
    ...existing,
    ...resolveSellingFields(input, existing),
    tracksImei,
    tracksBatch:
      input.tracksInventory &&
      (input.tracksBatch ?? existing.tracksBatch ?? false),
    name,
    alias: input.alias?.trim() ?? '',
    barcode,
    itemGroup: input.itemGroup?.trim() ?? '',
    hsnCode: input.hsnCode.trim(),
    gstRate: input.gstRate,
    baseUnit: input.baseUnit,
    alternateUnit: input.alternateUnit?.trim() ?? '',
    conversionFactor: input.conversionFactor?.trim() || '1',
    mrp: input.mrp?.trim() || '0.00',
    reorderLevel: input.reorderLevel?.trim() || '0',
    purchaseRate: input.purchaseRate,
    saleRate: input.saleRate,
    tracksInventory: input.tracksInventory,
  })
}

export type DeleteItemDependencies = {
  items: ItemRepository
  stock: {
    listByCompanyId: (companyId: string) => Promise<Array<{ itemId: string }>>
  }
  /** Recurring templates keep item ids in JSON, which no foreign key guards. */
  recurring?: {
    listByCompanyId: (companyId: string) => Promise<
      Array<{
        status: string
        template: { lines: Array<{ itemId: string }> }
      }>
    >
  }
}

/**
 * Deletes an item nothing refers to. Items with history stay, so bills, stock
 * and the ledger keep pointing at something.
 */
export async function deleteItem(
  deps: DeleteItemDependencies,
  companyId: string,
  itemId: string,
): Promise<ItemRecord> {
  const item = await deps.items.findById(itemId)
  if (!item || item.companyId !== companyId) {
    throw new ItemNotFoundError(itemId)
  }

  const movements = await deps.stock.listByCompanyId(companyId)
  if (movements.some((movement) => movement.itemId === itemId)) {
    throw new ItemInUseError(
      `${item.name} has stock or bills against it, so it cannot be deleted.`,
    )
  }

  const schedules = (await deps.recurring?.listByCompanyId(companyId)) ?? []
  const isScheduled = schedules.some(
    (schedule) =>
      schedule.status !== 'ended' &&
      schedule.template.lines.some((line) => line.itemId === itemId),
  )
  if (isScheduled) {
    throw new ItemInUseError(
      `${item.name} is on a recurring invoice. Stop that first.`,
    )
  }

  await deps.items.delete(companyId, itemId)
  return item
}

export async function listItemsByCompany(
  repository: ItemRepository,
  companyId: string,
): Promise<Array<ItemRecord>> {
  return repository.listByCompanyId(companyId)
}

/**
 * Gives each listed item without a barcode an in-store EAN-13 so its label can
 * be printed and scanned at billing. Returns the listed items.
 */
export async function assignMissingBarcodes(
  repository: ItemRepository,
  input: { companyId: string; itemIds: Array<string> },
): Promise<Array<ItemRecord>> {
  const companyItems = await repository.listByCompanyId(input.companyId)
  const byId = new Map(companyItems.map((item) => [item.id, item]))
  const taken = new Set(
    companyItems.map((item) => item.barcode ?? '').filter(Boolean),
  )

  const result: Array<ItemRecord> = []
  for (const itemId of input.itemIds) {
    const item = byId.get(itemId)
    if (!item) throw new ItemNotFoundError(itemId)
    if (item.barcode) {
      result.push(item)
      continue
    }
    const barcode = generateInStoreEan13(taken)
    taken.add(barcode)
    result.push(await repository.update({ ...item, barcode }))
  }
  return result
}
