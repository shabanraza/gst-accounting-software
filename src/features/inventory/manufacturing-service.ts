import Decimal from 'decimal.js'

import { ensureSystemLedger } from '#/features/accounting/chart-of-accounts.ts'
import { postLedgerEntry } from '#/features/accounting/posting-engine.ts'
import { nextDocumentNumber } from '#/features/documents/document-sequence-service.ts'
import {
  allocateBatches,
  assertBatchesUnsold,
  batchStock,
  BatchStockError,
  settleBatchExpiry,
} from '#/features/inventory/batch-stock.ts'
import { godownQuantity } from '#/features/inventory/godown-stock-service.ts'
import {
  InsufficientStockError,
  recordStockMovements,
} from '#/features/inventory/stock-movement-service.ts'
import { DomainError } from '#/lib/domain-error.ts'

import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type { FinancialYearRepository } from '#/features/companies/financial-year-service.ts'
import type { DocumentSequenceRepository } from '#/features/documents/document-sequence-service.ts'
import type {
  ItemRecord,
  ItemRepository,
} from '#/features/inventory/item-service.ts'
import type {
  StockBalanceRepository,
  StockMovementRecord,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

export const MANUFACTURE_REFERENCE_TYPE = 'manufacture'
export const MANUFACTURE_CANCEL_REFERENCE_TYPE = 'manufacture_cancel'

export type ManufacturingDependencies = {
  stock: StockMovementRepository & StockBalanceRepository
  items: ItemRepository
  sequences: DocumentSequenceRepository
  financialYears: FinancialYearRepository
  posting: LedgerPostingRepository
  ledgers: LedgerAccountRepository
}

export type MaterialInput = { itemId: string; quantity: string }

export type PostManufactureInput = {
  companyId: string
  date: string
  /** The item being made. */
  itemId: string
  quantity: string
  /** Total used for the whole quantity made. */
  materials: Array<MaterialInput>
  /** Labour, power and the like, added to the made item's cost. */
  otherCost?: string
  /** Needed when the made item is kept by batch. */
  batchNo?: string
  expiryDate?: string
  godownName?: string
}

export type ManufactureEntry = {
  documentNumber: string
  date: string
  itemId: string
  quantity: string
  unit: string
  /** Materials and other costs: what the finished stock is worth. */
  cost: string
  otherCost: string
  batchNo: string
  expiryDate: string
  materials: Array<MaterialInput & { unit: string; cost: string }>
  cancelled: boolean
}

export class InvalidManufactureError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidManufactureError'
  }
}

/** A godown must hold what leaves it, not just the business as a whole. */
async function assertInGodown(
  stock: StockMovementRepository,
  companyId: string,
  godownName: string,
  defaultGodownName: string,
  needs: Array<{ itemId: string; name: string; quantity: string }>,
) {
  const movements = await stock.listByCompanyId(companyId)
  for (const need of needs) {
    const held = godownQuantity(
      movements,
      need.itemId,
      godownName,
      defaultGodownName,
    )
    if (new Decimal(need.quantity).gt(held)) {
      throw new InsufficientStockError(
        `${need.name} in ${godownName}`,
        need.quantity,
        held,
      )
    }
  }
}

const plain = (value: Decimal) => value.toDecimalPlaces(3).toString()

function positive(value: string) {
  const text = value.trim()
  if (!/^\d+(\.\d{1,3})?$/.test(text) || new Decimal(text).lte(0)) {
    throw new InvalidManufactureError('Enter a quantity greater than zero')
  }
  return plain(new Decimal(text))
}

async function stockedItem(
  items: ItemRepository,
  companyId: string,
  itemId: string,
): Promise<ItemRecord> {
  const item = await items.findById(itemId)
  if (!item || item.companyId !== companyId) {
    throw new InvalidManufactureError('Item not found')
  }
  if (!item.tracksInventory) {
    throw new InvalidManufactureError(`${item.name} does not track stock`)
  }
  if (item.tracksImei) {
    throw new InvalidManufactureError(
      `${item.name} is tracked by IMEI, so it cannot be used here`,
    )
  }
  return item
}

/** The materials of an earlier run, for the quantity now being made. */
export function scaledMaterials(
  last: { quantity: string; materials: Array<MaterialInput> },
  quantity: string,
): Array<MaterialInput> {
  const factor = new Decimal(quantity).div(last.quantity)
  return last.materials.map((row) => ({
    itemId: row.itemId,
    quantity: plain(factor.times(row.quantity)),
  }))
}

const sumValues = (movements: Array<StockMovementRecord>) =>
  movements.reduce((sum, row) => sum.plus(row.value), new Decimal(0))

/**
 * Moves other costs into stock, or back out when `amount` is negative. The
 * payment itself is an expense, recorded on its own; this takes it out of
 * expenses so it reaches profit only when the goods are sold.
 */
async function postOtherCost(
  deps: Pick<ManufacturingDependencies, 'posting' | 'ledgers'>,
  input: {
    companyId: string
    date: string
    narration: string
    amount: Decimal
  },
) {
  if (input.amount.isZero()) return
  const stockAccount = await ensureSystemLedger(
    deps.ledgers,
    input.companyId,
    'stock_in_hand',
  )
  const applied = await ensureSystemLedger(
    deps.ledgers,
    input.companyId,
    'manufacturing_cost',
  )
  const [debit, credit] = input.amount.gt(0)
    ? [stockAccount, applied]
    : [applied, stockAccount]
  const amount = input.amount.abs().toFixed(2)
  await postLedgerEntry(deps.posting, {
    companyId: input.companyId,
    entryDate: input.date,
    narration: input.narration,
    voucherType: 'journal',
    lines: [
      { ledgerAccountId: debit.id, debit: amount, credit: '0.00' },
      { ledgerAccountId: credit.id, debit: '0.00', credit: amount },
    ],
  })
}

/**
 * Uses up raw materials and brings the finished item in at their total cost.
 * Materials are stock already, so only other costs are posted to the ledger.
 */
export async function postManufacture(
  deps: ManufacturingDependencies,
  input: PostManufactureInput,
): Promise<ManufactureEntry> {
  const quantity = positive(input.quantity)
  if (input.materials.length === 0) {
    throw new InvalidManufactureError('Add at least one raw material')
  }
  const finished = await stockedItem(deps.items, input.companyId, input.itemId)
  const batchNo = finished.tracksBatch ? (input.batchNo?.trim() ?? '') : ''
  let expiryDate = finished.tracksBatch ? (input.expiryDate ?? '') : ''
  if (finished.tracksBatch && !batchNo) {
    throw new InvalidManufactureError(
      `Enter a batch number for ${finished.name}`,
    )
  }
  if (batchNo) {
    // Making more of a batch keeps the date already on record.
    const line = { itemId: finished.id, batchNo, expiryDate }
    await settleBatchExpiry(deps.stock, input.companyId, [line])
    expiryDate = line.expiryDate
  }
  if (expiryDate && expiryDate < input.date) {
    throw new InvalidManufactureError(
      'The expiry date is before the date of making',
    )
  }
  const otherText = input.otherCost?.trim() || '0'
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(otherText)) {
    throw new InvalidManufactureError('Enter the other costs as an amount')
  }
  const otherCost = new Decimal(otherText)
  const seen = new Set<string>()
  const materials: Array<{ item: ItemRecord; quantity: string }> = []
  for (const row of input.materials) {
    if (row.itemId === finished.id) {
      throw new InvalidManufactureError(
        `${finished.name} cannot be its own raw material`,
      )
    }
    if (seen.has(row.itemId)) {
      throw new InvalidManufactureError('List each raw material only once')
    }
    seen.add(row.itemId)
    materials.push({
      item: await stockedItem(deps.items, input.companyId, row.itemId),
      quantity: positive(row.quantity),
    })
  }

  if (input.godownName) {
    // Locked first, so two entries cannot both pass the check.
    await deps.stock.getBalances?.(
      input.companyId,
      materials.map(({ item }) => item.id),
    )
    await assertInGodown(
      deps.stock,
      input.companyId,
      input.godownName,
      input.godownName,
      materials.map(({ item, quantity: needed }) => ({
        itemId: item.id,
        name: item.name,
        quantity: needed,
      })),
    )
  }

  const years = await deps.financialYears.listByCompanyId(input.companyId)
  const year =
    years.find(
      (row) => row.startDate <= input.date && input.date <= row.endDate,
    ) ??
    years.find((row) => row.isActive) ??
    years.at(0)
  if (!year) {
    throw new InvalidManufactureError('Set up a financial year first')
  }
  const documentNumber = await nextDocumentNumber(deps.sequences, {
    companyId: input.companyId,
    financialYearId: year.id,
    voucherType: 'manufacture',
    series: 'MFG',
    padLength: 4,
  })
  const base = {
    companyId: input.companyId,
    referenceType: MANUFACTURE_REFERENCE_TYPE,
    referenceId: documentNumber,
    occurredOn: input.date,
    godownName: input.godownName,
  }

  // Expired batches never go into new stock.
  const batches = await batchStock(
    deps.stock,
    input.companyId,
    materials.filter(({ item }) => item.tracksBatch).map(({ item }) => item.id),
  )
  const leaving = materials.flatMap(({ item, quantity: needed }) => {
    const line = {
      ...base,
      itemId: item.id,
      itemName: item.name,
      movementType: 'adjustment_out' as const,
      quantity: needed,
      unit: item.baseUnit,
    }
    if (!item.tracksBatch) return [line]
    // Counted in thousandths, so part quantities are shared out exactly.
    let parts: ReturnType<typeof allocateBatches>
    try {
      parts = allocateBatches(batches, {
        itemId: item.id,
        itemName: item.name,
        quantity: new Decimal(needed).times(1000).toString(),
        unitFactor: '0.001',
        onDate: input.date,
      })
    } catch (error) {
      if (!(error instanceof BatchStockError)) throw error
      // The shortage would otherwise be quoted in thousandths.
      throw new BatchStockError(
        `${item.name}: the batches in date do not have ${needed}.`,
      )
    }
    return parts.map((part) => ({
      ...line,
      batchNo: part.batchNo,
      expiryDate: part.expiryDate,
      quantity: plain(new Decimal(part.quantity).div(1000)),
    }))
  })
  // One write for all materials: a shortage in any of them stops the lot.
  const used = await recordStockMovements(deps.stock, deps.stock, leaving)
  const made = await recordStockMovements(deps.stock, deps.stock, [
    {
      ...base,
      itemId: finished.id,
      movementType: 'adjustment' as const,
      quantity,
      unit: finished.baseUnit,
      value: sumValues(used).plus(otherCost).toFixed(2),
      batchNo,
      expiryDate,
    },
  ])
  await postOtherCost(deps, {
    companyId: input.companyId,
    date: input.date,
    narration: `Manufacturing ${documentNumber}: other costs`,
    amount: otherCost,
  })
  return toEntry([...used, ...made], false)
}

function toEntry(
  movements: Array<StockMovementRecord>,
  cancelled: boolean,
): ManufactureEntry {
  const made = movements.find((row) => row.direction === 'in')!
  const materials = new Map<string, ManufactureEntry['materials'][number]>()
  // A material taken from two batches reads as one row.
  for (const row of movements.filter((entry) => entry.direction === 'out')) {
    const seen = materials.get(row.itemId)
    materials.set(row.itemId, {
      itemId: row.itemId,
      unit: row.unit,
      quantity: plain(new Decimal(seen?.quantity ?? 0).plus(row.quantity)),
      cost: new Decimal(seen?.cost ?? 0).plus(row.value).toFixed(2),
    })
  }
  return {
    documentNumber: made.referenceId,
    date: made.occurredOn,
    itemId: made.itemId,
    quantity: made.quantity,
    unit: made.unit,
    cost: made.value,
    otherCost: new Decimal(made.value)
      .minus(sumValues(movements.filter((row) => row.direction === 'out')))
      .toFixed(2),
    batchNo: made.batchNo ?? '',
    expiryDate: made.expiryDate ?? '',
    materials: [...materials.values()],
    cancelled,
  }
}

/** Newest first. */
export async function listManufactures(
  deps: Pick<ManufacturingDependencies, 'stock'>,
  companyId: string,
): Promise<Array<ManufactureEntry>> {
  const movements = await deps.stock.listByCompanyId(companyId)
  const cancelled = new Set(
    movements
      .filter((row) => row.referenceType === MANUFACTURE_CANCEL_REFERENCE_TYPE)
      .map((row) => row.referenceId),
  )
  const groups = new Map<string, Array<StockMovementRecord>>()
  for (const row of movements) {
    if (row.referenceType !== MANUFACTURE_REFERENCE_TYPE) continue
    const group = groups.get(row.referenceId)
    if (group) group.push(row)
    else groups.set(row.referenceId, [row])
  }
  return [...groups]
    .map(([number, rows]) => toEntry(rows, cancelled.has(number)))
    .sort(
      (left, right) =>
        right.date.localeCompare(left.date) ||
        right.documentNumber.localeCompare(left.documentNumber),
    )
}

/**
 * Takes the finished stock out again and returns the materials. Whatever value
 * leaves with the finished item is shared back over the materials in the
 * proportion they went in, so the total stock value does not move.
 */
export async function cancelManufacture(
  deps: Pick<
    ManufacturingDependencies,
    'stock' | 'items' | 'posting' | 'ledgers'
  >,
  input: {
    companyId: string
    documentNumber: string
    defaultGodownName?: string
  },
): Promise<void> {
  const original = await deps.stock.listByReference(
    input.companyId,
    MANUFACTURE_REFERENCE_TYPE,
    input.documentNumber,
  )
  if (original.length === 0) {
    throw new InvalidManufactureError('Manufacturing entry not found')
  }
  // Locks the balances first, so two cancels cannot both get through.
  await deps.stock.getBalances?.(input.companyId, [
    ...new Set(original.map((row) => row.itemId)),
  ])
  const undone = await deps.stock.listByReference(
    input.companyId,
    MANUFACTURE_CANCEL_REFERENCE_TYPE,
    input.documentNumber,
  )
  if (undone.length > 0) {
    throw new InvalidManufactureError(
      `${input.documentNumber} is already cancelled`,
    )
  }

  const made = original.find((row) => row.direction === 'in')!
  const used = original.filter((row) => row.direction === 'out')
  const base = {
    companyId: input.companyId,
    referenceType: MANUFACTURE_CANCEL_REFERENCE_TYPE,
    referenceId: input.documentNumber,
    occurredOn: made.occurredOn,
  }
  const madeName = (await deps.items.findById(made.itemId))?.name ?? 'the item'
  if (made.godownName) {
    await assertInGodown(
      deps.stock,
      input.companyId,
      made.godownName,
      input.defaultGodownName ?? made.godownName,
      [{ itemId: made.itemId, name: madeName, quantity: made.quantity }],
    )
  }
  if (made.batchNo) {
    await assertBatchesUnsold(
      deps.stock,
      input.companyId,
      [
        {
          itemId: made.itemId,
          batchNo: made.batchNo,
          quantity: made.quantity,
        },
      ],
      new Map([[made.itemId, madeName]]),
    )
  }
  const [taken] = await recordStockMovements(deps.stock, deps.stock, [
    {
      ...base,
      itemId: made.itemId,
      itemName: madeName,
      movementType: 'adjustment_out' as const,
      quantity: made.quantity,
      unit: made.unit,
      godownName: made.godownName,
      batchNo: made.batchNo,
      expiryDate: made.expiryDate,
    },
  ])

  // Other costs come back out of stock; the materials share the rest.
  const total = sumValues(used)
  const takenValue = new Decimal(taken.value)
  const otherBack = Decimal.max(
    0,
    Decimal.min(takenValue, new Decimal(made.value).minus(total)),
  )
  const materialsValue = takenValue.minus(otherBack)
  let left = materialsValue
  await recordStockMovements(
    deps.stock,
    deps.stock,
    used.map((row, index) => {
      // Rounding up could leave the last row with less than nothing.
      const share =
        index === used.length - 1
          ? left
          : total.gt(0)
            ? Decimal.min(
                left,
                materialsValue.times(row.value).div(total).toDecimalPlaces(2),
              )
            : new Decimal(0)
      left = left.minus(share)
      return {
        ...base,
        itemId: row.itemId,
        movementType: 'adjustment' as const,
        quantity: row.quantity,
        unit: row.unit,
        godownName: row.godownName,
        batchNo: row.batchNo,
        expiryDate: row.expiryDate,
        value: share.toFixed(2),
      }
    }),
  )
  await postOtherCost(deps, {
    companyId: input.companyId,
    date: made.occurredOn,
    narration: `Manufacturing ${input.documentNumber} cancelled: other costs`,
    amount: otherBack.negated(),
  })
}
