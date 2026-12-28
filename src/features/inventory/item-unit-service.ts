import Decimal from 'decimal.js'

import { DomainError } from '#/lib/domain-error.ts'
import { isValidImei } from '#/features/inventory/imei.ts'

export { isValidImei }

export type ImeiPair = { imei1: string; imei2?: string }

export type ItemUnitStatus = 'in_stock' | 'sold' | 'returned'

export type ItemUnitRecord = {
  id: string
  companyId: string
  itemId: string
  imei1: string
  /** Blank for a single-SIM handset. */
  imei2: string
  godownName: string | null
  purchaseBillId: string | null
  salesInvoiceId: string | null
  status: ItemUnitStatus
  createdAt: Date
}

export interface ItemUnitRepository {
  createMany: (units: Array<ItemUnitRecord>) => Promise<void>
  listByCompanyId: (companyId: string) => Promise<Array<ItemUnitRecord>>
  /** Handsets carrying any of these numbers in either slot. */
  findByImeis: (
    companyId: string,
    imeis: Array<string>,
  ) => Promise<Array<ItemUnitRecord>>
  /** Changes only rows still in `from`; returns how many changed. */
  transition: (
    companyId: string,
    ids: Array<string>,
    from: ItemUnitStatus,
    to: { status: ItemUnitStatus; salesInvoiceId: string | null },
  ) => Promise<number>
}

export class ImeiError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'ImeiError'
  }
}

/** What the handset rules need to know about an item. */
export type ImeiItem = {
  id: string
  companyId: string
  name: string
  tracksImei?: boolean
  baseUnit: string
}

export type HandsetLine = {
  quantity: string
  unit: string
  imeis?: Array<ImeiPair>
}

function required(units: ItemUnitRepository | undefined): ItemUnitRepository {
  if (!units) throw new ImeiError('IMEI records are not available.')
  return units
}

/**
 * The cleaned numbers on a line, or null for an item without IMEI tracking.
 * Every handset on a tracked line must be named.
 */
export function lineImeis(
  item: ImeiItem,
  line: HandsetLine,
): Array<Required<ImeiPair>> | null {
  const imeis = (line.imeis ?? []).map((entry) => ({
    imei1: entry.imei1.trim(),
    imei2: entry.imei2?.trim() ?? '',
  }))
  if (!item.tracksImei) {
    if (imeis.length > 0) {
      throw new ImeiError(`${item.name} does not track IMEI numbers.`)
    }
    return null
  }
  if (line.unit !== item.baseUnit) {
    throw new ImeiError(
      `${item.name} is tracked by IMEI, so bill it in ${item.baseUnit}.`,
    )
  }
  const quantity = new Decimal(line.quantity || '0')
  if (!quantity.isInteger() || !quantity.eq(imeis.length)) {
    throw new ImeiError(
      `${item.name}: enter IMEI numbers for all ${line.quantity} handsets.`,
    )
  }
  const seen = new Set<string>()
  for (const number of imeis.flatMap((entry) => [entry.imei1, entry.imei2])) {
    if (!number) continue
    if (seen.has(number)) {
      throw new ImeiError(`IMEI ${number} is entered twice.`)
    }
    seen.add(number)
  }
  return imeis
}

export async function registerHandsets(
  units: ItemUnitRepository | undefined,
  item: ImeiItem,
  line: HandsetLine & {
    godownName?: string | null
    purchaseBillId?: string | null
  },
): Promise<Array<Required<ImeiPair>>> {
  const imeis = lineImeis(item, line)
  if (!imeis) return []
  for (const { imei1, imei2 } of imeis) {
    for (const number of imei2 ? [imei1, imei2] : [imei1]) {
      if (!isValidImei(number)) {
        throw new ImeiError(`${number || 'IMEI 1'} is not a valid IMEI.`)
      }
    }
  }
  const repository = required(units)
  const numbers = imeis
    .flatMap((entry) => [entry.imei1, entry.imei2])
    .filter(Boolean)
  const taken = (await repository.findByImeis(item.companyId, numbers)).at(0)
  if (taken) {
    const number = numbers.find(
      (entry) => entry === taken.imei1 || entry === taken.imei2,
    )
    throw new ImeiError(`IMEI ${number} is already recorded.`)
  }
  await repository.createMany(
    imeis.map((entry) => ({
      ...entry,
      id: crypto.randomUUID(),
      companyId: item.companyId,
      itemId: item.id,
      godownName: line.godownName ?? null,
      purchaseBillId: line.purchaseBillId ?? null,
      salesInvoiceId: null,
      status: 'in_stock' as const,
      createdAt: new Date(),
    })),
  )
  return imeis
}

/**
 * Moves the handsets a line names (by either number) from one state to
 * another, and returns both numbers of each.
 */
async function moveHandsets(
  units: ItemUnitRepository | undefined,
  item: ImeiItem,
  line: HandsetLine,
  rule: {
    from: ItemUnitStatus
    to: { status: ItemUnitStatus; salesInvoiceId: string | null }
    accepts?: (unit: ItemUnitRecord) => boolean
    refusal: (number: string) => string
  },
): Promise<Array<Required<ImeiPair>>> {
  const imeis = lineImeis(item, line)
  if (!imeis) return []
  const repository = required(units)
  const found = await repository.findByImeis(
    item.companyId,
    imeis.map((entry) => entry.imei1),
  )

  const chosen: Array<ItemUnitRecord> = []
  for (const { imei1 } of imeis) {
    const unit = found.find(
      (entry) =>
        entry.itemId === item.id &&
        (entry.imei1 === imei1 || entry.imei2 === imei1),
    )
    if (!unit || unit.status !== rule.from || !(rule.accepts?.(unit) ?? true)) {
      throw new ImeiError(rule.refusal(imei1))
    }
    if (chosen.includes(unit)) {
      throw new ImeiError(`The handset with IMEI ${imei1} is entered twice.`)
    }
    chosen.push(unit)
  }

  const result = chosen.map(({ imei1, imei2 }) => ({ imei1, imei2 }))
  const changed = await repository.transition(
    item.companyId,
    chosen.map((unit) => unit.id),
    rule.from,
    rule.to,
  )
  // Another bill took one of them between the read and the write.
  if (changed !== chosen.length) {
    throw new ImeiError(`${item.name}: a handset was just used elsewhere.`)
  }
  return result
}

export function sellHandsets(
  units: ItemUnitRepository | undefined,
  item: ImeiItem,
  line: HandsetLine & { salesInvoiceId: string; godownName?: string | null },
) {
  const { godownName } = line
  return moveHandsets(units, item, line, {
    from: 'in_stock',
    to: { status: 'sold', salesInvoiceId: line.salesInvoiceId },
    accepts: (unit) =>
      !godownName || !unit.godownName || unit.godownName === godownName,
    refusal: (number) =>
      `IMEI ${number} is not in stock for ${item.name}${
        godownName ? ` in ${godownName}` : ''
      }.`,
  })
}

export function returnHandsetsFromCustomer(
  units: ItemUnitRepository | undefined,
  item: ImeiItem,
  line: HandsetLine & { salesInvoiceId: string },
) {
  return moveHandsets(units, item, line, {
    from: 'sold',
    to: { status: 'in_stock', salesInvoiceId: null },
    accepts: (unit) => unit.salesInvoiceId === line.salesInvoiceId,
    refusal: (number) => `IMEI ${number} was not sold on this invoice.`,
  })
}

export function returnHandsetsToSupplier(
  units: ItemUnitRepository | undefined,
  item: ImeiItem,
  line: HandsetLine & { purchaseBillId: string },
) {
  return moveHandsets(units, item, line, {
    from: 'in_stock',
    to: { status: 'returned', salesInvoiceId: null },
    accepts: (unit) => unit.purchaseBillId === line.purchaseBillId,
    refusal: (number) =>
      `IMEI ${number} is not in stock from this purchase bill.`,
  })
}

/** A cancelled invoice gives back every handset it sold. */
export async function releaseSoldHandsets(
  units: ItemUnitRepository | undefined,
  companyId: string,
  salesInvoiceId: string,
) {
  if (!units) return
  const sold = (await units.listByCompanyId(companyId)).filter(
    (unit) => unit.salesInvoiceId === salesInvoiceId && unit.status === 'sold',
  )
  if (sold.length === 0) return
  await units.transition(
    companyId,
    sold.map((unit) => unit.id),
    'sold',
    { status: 'in_stock', salesInvoiceId: null },
  )
}
