import { createItem } from '#/features/inventory/item-service.ts'
import { registerHandsets } from '#/features/inventory/item-unit-service.ts'
import type {
  ImeiPair,
  ItemUnitRepository,
} from '#/features/inventory/item-unit-service.ts'
import {
  postOpeningStock,
  resolveOpeningStockAccounts,
} from '#/features/inventory/opening-stock-service.ts'

import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type {
  CreateItemInput,
  ItemRecord,
  ItemRepository,
} from '#/features/inventory/item-service.ts'
import type {
  StockBalanceRepository,
  StockMovementRecord,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'

export type CreateItemWithOpeningInput = CreateItemInput & {
  openingQuantity?: string | null
  openingOccurredOn?: string
  /** Cost per piece; the purchase rate when left out. */
  openingRate?: string
  /** Godown the opening stock sits in. */
  openingGodown?: string
  /** One entry per opening handset, for an IMEI-tracked item. */
  openingImeis?: Array<ImeiPair>
}

export type CreateItemWithOpeningResult = {
  item: ItemRecord
  openingMovement: StockMovementRecord | null
}

export type CreateItemWithOpeningDependencies = {
  items: ItemRepository
  stock: StockMovementRepository & StockBalanceRepository
  posting: LedgerPostingRepository
  ledgers: LedgerAccountRepository
  units?: ItemUnitRepository
}

/** Opening stock is valued at its own rate, else the item's purchase rate. */
export async function createItemWithOpening(
  deps: CreateItemWithOpeningDependencies,
  input: CreateItemWithOpeningInput,
): Promise<CreateItemWithOpeningResult> {
  const {
    openingQuantity,
    openingOccurredOn,
    openingRate,
    openingGodown,
    openingImeis,
    ...itemInput
  } = input
  const qty = openingQuantity?.trim()
  const hasOpening = itemInput.tracksInventory && !!qty && Number(qty) !== 0
  const accounts = hasOpening
    ? await resolveOpeningStockAccounts(deps.ledgers, itemInput.companyId)
    : null

  const item = await createItem(deps.items, itemInput)

  if (!accounts || !qty) {
    return { item, openingMovement: null }
  }

  const { movement } = await postOpeningStock(deps, {
    ...accounts,
    companyId: item.companyId,
    itemId: item.id,
    itemName: item.name,
    unit: item.baseUnit,
    quantity: qty,
    godownName: openingGodown?.trim() || null,
    rate: openingRate?.trim() || item.purchaseRate,
    occurredOn: openingOccurredOn ?? new Date().toISOString().slice(0, 10),
    referenceType: 'item_opening',
    referenceId: item.id,
  })

  await registerHandsets(deps.units, item, {
    quantity: qty,
    unit: item.baseUnit,
    imeis: openingImeis,
    godownName: openingGodown?.trim() || null,
  })

  return { item, openingMovement: movement }
}
