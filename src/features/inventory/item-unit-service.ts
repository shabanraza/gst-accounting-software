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
  /** Deletes handsets still in stock; returns how many were deleted. */
  removeInStock: (companyId: string, ids: Array<string>) => Promise<number>
  /** Changes the numbers of a handset still in stock; returns how many changed. */
  renumber: (
    companyId: string,
    id: string,
    numbers: Required<ImeiPair>,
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
 * Every handset on a tracked line must be named, unless the numbers can
 * follow later, as on a purchase.
 */
export function lineImeis(
  item: ImeiItem,
  line: HandsetLine,
  options: { optional?: boolean } = {},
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
  if (options.optional && quantity.lt(imeis.length)) {
    throw new ImeiError(
      `${item.name}: there are more IMEI numbers than handsets.`,
    )
  }
  if (
    !quantity.isInteger() ||
    (!options.optional && !quantity.eq(imeis.length))
  ) {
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

/** Refuses numbers that are malformed, repeated or on another handset. */
async function assertNumbersFree(
  repository: ItemUnitRepository,
  companyId: string,
  handsets: Array<Required<ImeiPair>>,
  exceptUnitId?: string,
) {
  const numbers = handsets
    .flatMap((entry) => [entry.imei1, entry.imei2])
    .filter(Boolean)
  for (const { imei1, imei2 } of handsets) {
    for (const number of imei2 ? [imei1, imei2] : [imei1]) {
      if (!isValidImei(number)) {
        throw new ImeiError(`${number || 'IMEI 1'} is not a valid IMEI.`)
      }
    }
  }
  const twice = numbers.find((number, at) => numbers.indexOf(number) !== at)
  if (twice) throw new ImeiError(`IMEI ${twice} is entered twice.`)
  const taken = (await repository.findByImeis(companyId, numbers)).find(
    (unit) => unit.id !== exceptUnitId,
  )
  if (taken) {
    const number = numbers.find(
      (entry) => entry === taken.imei1 || entry === taken.imei2,
    )
    throw new ImeiError(`IMEI ${number} is already recorded.`)
  }
}

/** Corrects a mistyped number. A sold handset's number is on its invoice. */
export async function correctHandset(
  units: ItemUnitRepository | undefined,
  input: { companyId: string; unitId: string } & ImeiPair,
): Promise<{ before: ItemUnitRecord; after: ItemUnitRecord }> {
  const repository = required(units)
  const before = (await repository.listByCompanyId(input.companyId)).find(
    (unit) => unit.id === input.unitId,
  )
  if (!before) throw new ImeiError('Handset not found.')
  const numbers = {
    imei1: input.imei1.trim(),
    imei2: input.imei2?.trim() ?? '',
  }
  await assertNumbersFree(repository, input.companyId, [numbers], before.id)
  const changed = await repository.renumber(input.companyId, before.id, numbers)
  if (changed !== 1) {
    throw new ImeiError('An IMEI can be corrected only while it is in stock.')
  }
  return { before, after: { ...before, ...numbers } }
}

/** Records new handsets in one write. */
async function addHandsets(
  units: ItemUnitRepository | undefined,
  item: ImeiItem,
  handsets: Array<
    Required<ImeiPair> & Pick<ItemUnitRecord, 'godownName' | 'purchaseBillId'>
  >,
) {
  const repository = required(units)
  await assertNumbersFree(repository, item.companyId, handsets)
  await repository.createMany(
    handsets.map((entry) => ({
      ...entry,
      id: crypto.randomUUID(),
      companyId: item.companyId,
      itemId: item.id,
      salesInvoiceId: null,
      status: 'in_stock' as const,
      createdAt: new Date(),
    })),
  )
}

export async function registerHandsets(
  units: ItemUnitRepository | undefined,
  item: ImeiItem,
  line: HandsetLine & {
    godownName?: string | null
    purchaseBillId?: string | null
  },
): Promise<Array<Required<ImeiPair>>> {
  const imeis = lineImeis(item, line, {
    optional: Boolean(line.purchaseBillId),
  })
  if (!imeis || imeis.length === 0) return []
  await addHandsets(
    units,
    item,
    imeis.map((entry) => ({
      ...entry,
      godownName: line.godownName ?? null,
      purchaseBillId: line.purchaseBillId ?? null,
    })),
  )
  return imeis
}

/** Whether a bill line names every handset it bought. */
export function namesEveryHandset(line: {
  quantity: string
  imeis?: Array<ImeiPair> | null
}): boolean {
  return (line.imeis?.length ?? 0) >= Number(line.quantity)
}

export type HandsetGap = { godownName: string; missing: number }

/** Stock on hand that no handset record covers, godown by godown. */
export function handsetGaps(
  stock: Array<{ godownName: string; quantity: string }>,
  units: Array<ItemUnitRecord>,
  defaultGodownName: string,
): Array<HandsetGap> {
  return stock.flatMap(({ godownName, quantity }) => {
    const onHand = new Decimal(quantity)
    if (onHand.isNegative() || !onHand.isInteger()) {
      throw new ImeiError(
        `Correct the stock in ${godownName} (${quantity}) before adding IMEI numbers.`,
      )
    }
    const recorded = units.filter(
      (unit) =>
        unit.status === 'in_stock' &&
        (unit.godownName ?? defaultGodownName) === godownName,
    ).length
    const missing = onHand.toNumber() - recorded
    return missing > 0 ? [{ godownName, missing }] : []
  })
}

/**
 * Records the numbers of handsets already in stock. Stock does not move.
 * Turning tracking on needs them all; after that they can come in parts.
 */
export async function numberHandsets(
  units: ItemUnitRepository | undefined,
  item: ImeiItem,
  gaps: Array<HandsetGap>,
  godowns: Array<{ godownName: string; imeis: Array<ImeiPair> }>,
  alreadyTracked = false,
) {
  for (const { godownName } of godowns) {
    if (!gaps.some((gap) => gap.godownName === godownName)) {
      throw new ImeiError(`${godownName} has no handsets waiting for numbers.`)
    }
  }
  const handsets = gaps.flatMap(({ godownName, missing }) => {
    const entered =
      godowns.find((entry) => entry.godownName === godownName)?.imeis ?? []
    if (
      entered.length > missing ||
      (!alreadyTracked && entered.length < missing)
    ) {
      throw new ImeiError(
        `Enter IMEI numbers for all ${missing} handsets in ${godownName}.`,
      )
    }
    return entered.map((entry) => ({
      imei1: entry.imei1.trim(),
      imei2: entry.imei2?.trim() ?? '',
      godownName,
      purchaseBillId: null,
    }))
  })
  if (handsets.length > 0) await addHandsets(units, item, handsets)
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
  line: HandsetLine & { purchaseBillId: string; billNamesHandsets: boolean },
) {
  return moveHandsets(units, item, line, {
    from: 'in_stock',
    to: { status: 'returned', salesInvoiceId: null },
    accepts: (unit) =>
      unit.purchaseBillId === line.purchaseBillId ||
      (!line.billNamesHandsets && unit.purchaseBillId === null),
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

/** A cancelled purchase bill takes its handsets off the books. */
export async function removeBoughtHandsets(
  units: ItemUnitRepository | undefined,
  companyId: string,
  purchaseBillId: string,
) {
  if (!units) return
  const bought = (await units.listByCompanyId(companyId)).filter(
    (unit) => unit.purchaseBillId === purchaseBillId,
  )
  const gone = bought.find((unit) => unit.status !== 'in_stock')
  if (gone) {
    throw new ImeiError(
      `IMEI ${gone.imei1} is already sold, so this bill cannot be changed.`,
    )
  }
  if (bought.length === 0) return
  const removed = await units.removeInStock(
    companyId,
    bought.map((unit) => unit.id),
  )
  if (removed !== bought.length) {
    throw new ImeiError('A handset from this bill was just used elsewhere.')
  }
}
