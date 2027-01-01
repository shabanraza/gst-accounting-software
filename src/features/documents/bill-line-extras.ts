import Decimal from 'decimal.js'

import { DomainError } from '#/lib/domain-error.ts'

/** What a bill line can carry besides its price. */
export type BillLineExtras = {
  /** Printed under the item, e.g. a colour or a warranty. */
  note?: string
  /** Goods handed over without charge: they move stock, not money. */
  freeQuantity?: string
}

export class InvalidFreeQuantityError extends DomainError {
  constructor(message = 'Enter a free quantity of 0 or more.') {
    super(message)
    this.name = 'InvalidFreeQuantityError'
  }
}

/** The extras of a line as they are stored. */
export function billLineExtras(
  line: BillLineExtras & { imeis?: Array<unknown> | null },
): Required<BillLineExtras> {
  const typed = line.freeQuantity?.trim() || '0'
  if (!/^\d*\.?\d+$/.test(typed)) throw new InvalidFreeQuantityError()
  const free = new Decimal(typed)
  if (free.gt(0) && line.imeis?.length) {
    throw new InvalidFreeQuantityError(
      'Give a free handset its own line with a 100% discount, so its IMEI number is kept.',
    )
  }
  return { note: line.note?.trim() ?? '', freeQuantity: free.toString() }
}

/** Everything that leaves or enters stock with a line. */
export function suppliedQuantity(line: {
  quantity: string
  freeQuantity?: string
}): string {
  return new Decimal(line.quantity).plus(line.freeQuantity || '0').toString()
}

/** The item as it reads on paper, with its note and free goods below it. */
export function billLineText(
  line: BillLineExtras & {
    description: string
    unit: string
    batchNo?: string
    expiryDate?: string
  },
): string {
  const free = new Decimal(line.freeQuantity || '0')
  return [
    line.description,
    line.note?.trim(),
    line.batchNo
      ? `Batch ${line.batchNo}${line.expiryDate ? ` · Expiry ${line.expiryDate}` : ''}`
      : '',
    free.gt(0) ? `Free: ${free.toString()} ${line.unit}` : '',
  ]
    .filter(Boolean)
    .join('\n')
}
