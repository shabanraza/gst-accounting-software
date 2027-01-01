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
    const purchased =
      movement.movementType === undefined ||
      movement.movementType === 'purchase_in'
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

/**
 * Picks the batch a sale line comes out of and takes the quantity off
 * `balances`. With no choice made, the soonest expiry that covers the whole
 * line goes first, and undated stock last.
 */
export function takeFromBatch(
  balances: Array<BatchBalance>,
  line: {
    itemId: string
    itemName: string
    quantity: string
    batchNo?: string
    onDate: string
  },
): BatchRef {
  const quantity = new Decimal(line.quantity)
  const own = balances.filter((batch) => batch.itemId === line.itemId)
  let batch: BatchBalance | undefined
  if (line.batchNo) {
    batch = own.find((entry) => entry.batchNo === line.batchNo)
    if (!batch) {
      throw new BatchStockError(
        `${line.itemName} has no batch ${line.batchNo}.`,
      )
    }
    if (isExpired(batch, line.onDate)) {
      throw new BatchStockError(
        `${line.itemName} batch ${line.batchNo} expired on ${batch.expiryDate}.`,
      )
    }
    if (quantity.gt(batch.quantity)) {
      throw new BatchStockError(
        `${line.itemName} batch ${line.batchNo} has only ${batch.quantity} left.`,
      )
    }
  } else {
    batch = own
      .filter(
        (entry) =>
          !isExpired(entry, line.onDate) && quantity.lte(entry.quantity),
      )
      .sort((a, b) =>
        (a.expiryDate || '9999').localeCompare(b.expiryDate || '9999'),
      )
      .at(0)
    if (!batch) {
      throw new BatchStockError(
        `${line.itemName}: no single batch in date has ${line.quantity}. Choose batches and split the line.`,
      )
    }
  }
  batch.quantity = new Decimal(batch.quantity).minus(quantity).toString()
  return { batchNo: batch.batchNo, expiryDate: batch.expiryDate }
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
