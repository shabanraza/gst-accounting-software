import Decimal from 'decimal.js'

import { DomainError } from '#/lib/domain-error.ts'

import type {
  StockBalanceRepository,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'

export type BatchRef = { batchNo: string; expiryDate: string }

export type BatchBalance = BatchRef & { itemId: string; quantity: string }

type BatchMovement = {
  itemId: string
  direction: 'in' | 'out'
  quantity: string
  batchNo?: string
  expiryDate?: string
  movementType?: string
  referenceType?: string
  referenceId?: string
  createdAt?: Date
}

export class BatchStockError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'BatchStockError'
  }
}

/** Stock on hand batch by batch, in base units. Blank is stock with no batch. */
export function batchBalances(
  movements: ReadonlyArray<BatchMovement>,
): Array<BatchBalance> {
  const found = new Map<string, BatchBalance>()
  const cancelled = new Set(
    movements
      .filter((row) => row.referenceType?.endsWith('_cancel'))
      .map((row) => row.referenceId),
  )
  // A date typed on a cancelled bill was a mistake, and the latest purchase
  // still standing is the one to believe.
  const inOrder = [...movements].sort(
    (a, b) => (a.createdAt?.getTime() ?? 0) - (b.createdAt?.getTime() ?? 0),
  )
  for (const movement of inOrder) {
    const batchNo = movement.batchNo ?? ''
    const key = `${movement.itemId}\u0000${batchNo}`
    const balance = found.get(key) ?? {
      itemId: movement.itemId,
      batchNo,
      expiryDate: '',
      quantity: '0',
    }
    const quantity = new Decimal(movement.quantity)
    balance.quantity = new Decimal(balance.quantity)
      .plus(movement.direction === 'in' ? quantity : quantity.neg())
      .toString()
    // Goods made in-house bring their expiry with them, as bought ones do.
    const purchased =
      movement.movementType === undefined ||
      movement.movementType === 'purchase_in' ||
      movement.referenceType === 'manufacture'
    if (
      movement.direction === 'in' &&
      purchased &&
      !cancelled.has(movement.referenceId)
    ) {
      balance.expiryDate = movement.expiryDate ?? ''
    }
    found.set(key, balance)
  }
  return [...found.values()]
}

const isExpired = (batch: BatchRef, onDate: string) =>
  batch.expiryDate !== '' && batch.expiryDate < onDate

/** Takes a sale line out of the batch the user chose. */
export function takeFromBatch(
  balances: Array<BatchBalance>,
  line: {
    itemId: string
    itemName: string
    quantity: string
    batchNo: string
    onDate: string
  },
): BatchRef {
  const batch = balances.find(
    (entry) => entry.itemId === line.itemId && entry.batchNo === line.batchNo,
  )
  if (!batch) {
    throw new BatchStockError(`${line.itemName} has no batch ${line.batchNo}.`)
  }
  if (isExpired(batch, line.onDate)) {
    throw new BatchStockError(
      `${line.itemName} batch ${line.batchNo} expired on ${batch.expiryDate}.`,
    )
  }
  if (new Decimal(line.quantity).gt(batch.quantity)) {
    throw new BatchStockError(
      `${line.itemName} batch ${line.batchNo} has only ${batch.quantity} left.`,
    )
  }
  batch.quantity = new Decimal(batch.quantity).minus(line.quantity).toString()
  return { batchNo: batch.batchNo, expiryDate: batch.expiryDate }
}

/**
 * Batches for a sale line with none chosen: soonest expiry first, undated
 * last, over as many as it takes. Quantities are in the line's unit, and a
 * batch gives whole units only when the line is in whole units.
 */
export function allocateBatches(
  balances: Array<BatchBalance>,
  line: {
    itemId: string
    itemName: string
    quantity: string
    unitFactor?: string
    onDate: string
  },
): Array<BatchRef & { quantity: string }> {
  const factor = new Decimal(line.unitFactor || '1')
  let left = new Decimal(line.quantity)
  const places = left.decimalPlaces() === 0 ? 0 : 3
  const parts: Array<BatchRef & { quantity: string }> = []
  const usable = balances
    .filter(
      (batch) => batch.itemId === line.itemId && !isExpired(batch, line.onDate),
    )
    .sort((a, b) =>
      (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'),
    )
  for (const batch of usable) {
    if (left.lte(0)) break
    const held = new Decimal(batch.quantity)
      .div(factor)
      .toDecimalPlaces(places, Decimal.ROUND_DOWN)
    const taken = Decimal.min(held, left)
    if (taken.lte(0)) continue
    batch.quantity = new Decimal(batch.quantity)
      .minus(taken.mul(factor))
      .toString()
    left = left.minus(taken)
    parts.push({
      batchNo: batch.batchNo,
      expiryDate: batch.expiryDate,
      quantity: taken.toString(),
    })
  }
  if (left.gt(0)) {
    throw new BatchStockError(
      `${line.itemName}: the batches in date do not have ${line.quantity}.`,
    )
  }
  return parts
}

type BatchReader = Pick<StockMovementRepository, 'listByItemIds'> &
  Partial<Pick<StockBalanceRepository, 'getBalances'>>

/**
 * Current batch stock of these items. The balances are read first because that
 * read locks the items, so two bills cannot take the same batch at once.
 */
export async function batchStock(
  stock: BatchReader,
  companyId: string,
  itemIds: Array<string>,
  withoutReferenceId?: string,
): Promise<Array<BatchBalance>> {
  const ids = [...new Set(itemIds)]
  if (ids.length === 0) return []
  await stock.getBalances?.(companyId, ids)
  const movements = await stock.listByItemIds(companyId, ids)
  return batchBalances(
    movements.filter((row) => row.referenceId !== withoutReferenceId),
  )
}

/**
 * A batch has one expiry date: a line repeating a batch takes the date already
 * on record, and may not contradict it.
 */
export async function settleBatchExpiry(
  stock: BatchReader,
  companyId: string,
  lines: Array<{ itemId: string; batchNo?: string; expiryDate?: string }>,
  /** The bill being edited, whose own dates are being replaced. */
  replacedBillId?: string,
) {
  const batched = lines.filter((line) => line.batchNo)
  const known = await batchStock(
    stock,
    companyId,
    batched.map((line) => line.itemId),
    replacedBillId,
  )
  for (const line of batched) {
    const same = known.find(
      (entry) => entry.itemId === line.itemId && entry.batchNo === line.batchNo,
    )
    if (!same?.expiryDate || Number(same.quantity) <= 0) continue
    if (line.expiryDate && line.expiryDate !== same.expiryDate) {
      throw new BatchStockError(
        `Batch ${line.batchNo} is already recorded with expiry ${same.expiryDate}.`,
      )
    }
    line.expiryDate = same.expiryDate
  }
}

/**
 * A bill made from a goods receipt adds no stock, so its batch has to be one
 * the receipt took in.
 */
export async function assertBatchesReceived(
  stock: BatchReader,
  companyId: string,
  lines: Array<{ itemId: string; batchNo?: string; expiryDate?: string }>,
) {
  const batched = lines.filter((line) => line.batchNo)
  const known = await batchStock(
    stock,
    companyId,
    batched.map((line) => line.itemId),
  )
  for (const line of batched) {
    const found = known.find(
      (entry) => entry.itemId === line.itemId && entry.batchNo === line.batchNo,
    )
    if (!found) {
      throw new BatchStockError(
        `Batch ${line.batchNo} was not received. Use the batch on the goods receipt.`,
      )
    }
    // The bill adds no stock, so a date typed here would never be recorded.
    if (line.expiryDate && line.expiryDate !== found.expiryDate) {
      throw new BatchStockError(
        found.expiryDate
          ? `Batch ${line.batchNo} was received with expiry ${found.expiryDate}.`
          : `Batch ${line.batchNo} was received without an expiry date. Leave it blank.`,
      )
    }
  }
}

/** Goods can only go back or be taken off a bill while their batch has them. */
export async function assertBatchesUnsold(
  stock: BatchReader,
  companyId: string,
  leaving: Array<{ itemId: string; batchNo?: string; quantity: string }>,
  itemNames: ReadonlyMap<string, string>,
) {
  const batched = leaving.filter((line) => line.batchNo)
  const balances = await batchStock(
    stock,
    companyId,
    batched.map((line) => line.itemId),
  )
  for (const line of batched) {
    const batch = balances.find(
      (entry) => entry.itemId === line.itemId && entry.batchNo === line.batchNo,
    )
    const left = new Decimal(batch?.quantity ?? '0')
    if (left.lt(line.quantity)) {
      throw new BatchStockError(
        `${itemNames.get(line.itemId) ?? 'Item'} batch ${line.batchNo} has already been sold from.`,
      )
    }
    if (batch) batch.quantity = left.minus(line.quantity).toString()
  }
}

/** The batch a returned line came from on the original document. */
export function returnBatch(
  originalLines: ReadonlyArray<{
    itemId: string
    batchNo?: string
    expiryDate?: string
  }>,
  line: { itemId: string; batchNo?: string },
): BatchRef {
  const own = originalLines.filter(
    (entry) =>
      entry.itemId === line.itemId &&
      (line.batchNo === undefined || (entry.batchNo ?? '') === line.batchNo),
  )
  const numbers = new Set(own.map((entry) => entry.batchNo ?? ''))
  if (numbers.size > 1) {
    throw new BatchStockError('Choose which batch is being returned.')
  }
  if (line.batchNo && own.length === 0) {
    throw new BatchStockError(`Batch ${line.batchNo} is not on this document.`)
  }
  return {
    batchNo: own[0]?.batchNo ?? '',
    expiryDate: own[0]?.expiryDate ?? '',
  }
}

/**
 * Write-offs and other stock leaving with no batch named comes out of the
 * oldest batches first, expired ones included, so no batch is left showing
 * goods that have gone.
 */
export async function splitAcrossBatches<
  TLine extends {
    itemId: string
    quantity: string
    movementType: string
    batchNo?: string
    expiryDate?: string
  },
>(
  stock: BatchReader,
  companyId: string,
  lines: Array<TLine>,
  /**
   * Undoing a purchase takes never-numbered stock first: a bill from before
   * batch tracking must not remove a batch entered since.
   */
  { blankFirst = false } = {},
): Promise<Array<TLine>> {
  const leaving = (line: TLine) =>
    !line.batchNo && /(_out)$/.test(line.movementType)
  const balances = await batchStock(
    stock,
    companyId,
    lines.filter(leaving).map((line) => line.itemId),
  )
  return lines.flatMap((line) => {
    const own = balances
      .filter((batch) => batch.itemId === line.itemId)
      .sort((a, b) =>
        (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'),
      )
    if (!leaving(line) || !own.some((batch) => batch.batchNo)) return [line]
    let left = new Decimal(line.quantity)
    if (blankFirst) {
      const blank = own.find((batch) => !batch.batchNo)
      const held = Decimal.max(0, blank?.quantity ?? 0)
      const taken = Decimal.min(held, left)
      if (blank) blank.quantity = held.minus(taken).toString()
      left = left.minus(taken)
      if (left.lte(0)) return [line]
    }
    const fromBlank = new Decimal(line.quantity).minus(left)
    const parts: Array<TLine> = []
    if (fromBlank.gt(0)) {
      parts.push({ ...line, quantity: fromBlank.toString() })
    }
    for (const batch of own) {
      const held = new Decimal(batch.quantity)
      if (!batch.batchNo || held.lte(0) || left.lte(0)) continue
      const taken = Decimal.min(held, left)
      batch.quantity = held.minus(taken).toString()
      left = left.minus(taken)
      parts.push({
        ...line,
        quantity: taken.toString(),
        batchNo: batch.batchNo,
        expiryDate: batch.expiryDate,
      })
    }
    // Whatever the batches cannot cover is stock that never had a number.
    if (left.gt(0)) parts.push({ ...line, quantity: left.toString() })
    return parts
  })
}
