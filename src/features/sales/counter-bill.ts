import Decimal from 'decimal.js'
import { z } from 'zod'

import {
  addScannedItem,
  computeVoucherLine,
  computeVoucherTotals,
  resolveBillDiscount,
} from '#/features/accounting/voucher-math.ts'
import { findItemByBarcode } from '#/features/inventory/barcode.ts'
import {
  SALE_PAYMENT_MODES,
  newPaymentDraft,
} from '#/features/sales/sale-payments.ts'

import type {
  BillDiscountMode,
  SupplyRegion,
  TaxMode,
  VoucherLineDraft,
} from '#/features/accounting/voucher-math.ts'
import type { PaymentDraft } from '#/features/sales/sale-payments.ts'

/** One bill open at the counter. */
export type CounterBill = {
  id: string
  /** The number on its tab; not the invoice number. */
  number: number
  lines: Array<VoucherLineDraft>
  /** Null is a walk-in customer. */
  customerId: string | null
  billDiscountMode: BillDiscountMode
  billDiscount: string
  payments: Array<PaymentDraft>
}

export type CounterState = { bills: Array<CounterBill>; activeId: string }

export type CounterSettings = {
  taxMode: TaxMode
  roundOff: boolean
  receiptWidth: '80' | '58'
}

export const defaultCounterSettings: CounterSettings = {
  taxMode: 'exclusive',
  roundOff: false,
  receiptWidth: '80',
}

/** A handset the counter can sell. */
export type CounterHandset = {
  id: string
  itemId: string
  imei1: string
  imei2: string
  status: string
  godownName: string | null
}

type ScanItem = { id: string; barcode?: string }
type LineFields = Omit<VoucherLineDraft, 'key' | 'quantity' | 'discountPercent'>

const lineSchema = z.object({
  key: z.string(),
  itemId: z.string(),
  itemName: z.string(),
  hsnCode: z.string(),
  gstRate: z.string(),
  unit: z.string(),
  unitFactor: z.string().optional(),
  uqc: z.string(),
  quantity: z.string(),
  rate: z.string(),
  discountPercent: z.string(),
  godownName: z.string(),
  imeis: z
    .array(z.object({ imei1: z.string(), imei2: z.string().optional() }))
    .optional(),
})

const stateSchema = z.object({
  activeId: z.string(),
  bills: z
    .array(
      z.object({
        id: z.string(),
        number: z.number(),
        lines: z.array(lineSchema),
        customerId: z.string().nullable(),
        billDiscountMode: z.enum(['amount', 'percent']),
        billDiscount: z.string(),
        payments: z
          .array(
            z.object({
              key: z.string(),
              mode: z.enum(SALE_PAYMENT_MODES),
              amount: z.string().nullable(),
              reference: z.string().optional(),
              accountId: z.string().optional(),
            }),
          )
          .min(1),
      }),
    )
    .min(1),
})

const settingsSchema = z.object({
  taxMode: z.enum(['exclusive', 'inclusive']),
  roundOff: z.boolean(),
  receiptWidth: z.enum(['80', '58']),
})

function parseJson(raw: string | null): unknown {
  if (!raw) return null
  try {
    return JSON.parse(raw)
  } catch {
    return null
  }
}

export function newCounterBill(number = 1): CounterBill {
  return {
    id: crypto.randomUUID(),
    number,
    lines: [],
    customerId: null,
    billDiscountMode: 'amount',
    billDiscount: '',
    payments: [newPaymentDraft()],
  }
}

export function newCounterState(): CounterState {
  const bill = newCounterBill()
  return { bills: [bill], activeId: bill.id }
}

/** The bills left open on this device, or one blank bill. */
export function restoreCounterState(raw: string | null): CounterState {
  const parsed = stateSchema.safeParse(parseJson(raw))
  if (!parsed.success) return newCounterState()
  const state = parsed.data
  return state.bills.some((bill) => bill.id === state.activeId)
    ? state
    : { ...state, activeId: state.bills[0].id }
}

export function restoreCounterSettings(raw: string | null): CounterSettings {
  const parsed = settingsSchema.safeParse(parseJson(raw))
  return parsed.success ? parsed.data : defaultCounterSettings
}

/** Opens another bill, numbered with the lowest number not on a tab. */
export function openCounterBill(state: CounterState): CounterState {
  const used = new Set(state.bills.map((bill) => bill.number))
  let number = 1
  while (used.has(number)) number += 1
  const bill = newCounterBill(number)
  return { bills: [...state.bills, bill], activeId: bill.id }
}

/** Takes a bill off the counter; there is always one open. */
export function closeCounterBill(
  state: CounterState,
  billId: string,
): CounterState {
  const index = state.bills.findIndex((bill) => bill.id === billId)
  const bills = state.bills.filter((bill) => bill.id !== billId)
  if (bills.length === 0) return newCounterState()
  return {
    bills,
    activeId:
      state.activeId === billId
        ? bills[Math.max(index - 1, 0)].id
        : state.activeId,
  }
}

export function patchCounterBill(
  state: CounterState,
  billId: string,
  patch: Partial<CounterBill>,
): CounterState {
  return {
    ...state,
    bills: state.bills.map((bill) =>
      bill.id === billId ? { ...bill, ...patch } : bill,
    ),
  }
}

export type ScanResult =
  | { kind: 'added'; lines: Array<VoucherLineDraft>; lineKey: string }
  | { kind: 'refused'; message: string }
  | { kind: 'unknown' }

/**
 * Puts what was scanned on the bill: a phone by either IMEI, or an item by its
 * barcode. A phone already on this or another open bill is refused.
 */
export function scanIntoBill<T extends ScanItem>(
  state: CounterState,
  code: string,
  shop: {
    items: ReadonlyArray<T>
    handsets: ReadonlyArray<CounterHandset>
    godownName: string
    lineFields: (item: T) => LineFields
  },
): ScanResult {
  const number = code.trim()
  if (!number) return { kind: 'unknown' }
  const bill = state.bills.find((entry) => entry.id === state.activeId)
  if (!bill) return { kind: 'unknown' }

  const handset = shop.handsets.find(
    (unit) => unit.imei1 === number || unit.imei2 === number,
  )
  const phone = shop.items.find((item) => item.id === handset?.itemId)
  if (handset && phone) {
    const holder = state.bills.find((entry) =>
      entry.lines.some((line) =>
        line.imeis?.some((unit) => unit.imei1 === handset.imei1),
      ),
    )
    if (holder) {
      return {
        kind: 'refused',
        message:
          holder.id === bill.id
            ? `IMEI ${number} is already on this bill.`
            : `IMEI ${number} is on bill ${holder.number}.`,
      }
    }
    if (!isSellable(handset, shop.godownName)) {
      return { kind: 'refused', message: `IMEI ${number} is not in stock.` }
    }
    return addHandset(bill.lines, shop.lineFields(phone), handset)
  }

  const item = findItemByBarcode(shop.items, number)
  if (!item) return { kind: 'unknown' }
  return addItem(bill.lines, shop.lineFields(item))
}

/** In stock, and in this godown when both name one. */
export function isSellable(unit: CounterHandset, godownName: string) {
  return (
    unit.status === 'in_stock' &&
    (!unit.godownName || !godownName || unit.godownName === godownName)
  )
}

/** One more of an item. A phone's quantity comes from its IMEIs instead. */
export function addItem(
  lines: Array<VoucherLineDraft>,
  fields: LineFields,
): Extract<ScanResult, { kind: 'added' }> {
  const next = addScannedItem(lines, fields)
  const line = next.find((entry, index) => entry !== lines.at(index))
  return { kind: 'added', lines: next, lineKey: line?.key ?? '' }
}

function addHandset(
  lines: Array<VoucherLineDraft>,
  fields: LineFields,
  handset: CounterHandset,
): Extract<ScanResult, { kind: 'added' }> {
  const existing = lines.find(
    (line) =>
      line.itemId === fields.itemId && line.godownName === fields.godownName,
  )
  const added = existing
    ? { lines, lineKey: existing.key }
    : addItem(lines, fields)
  return {
    kind: 'added',
    lineKey: added.lineKey,
    lines: added.lines.map((line) => {
      if (line.key !== added.lineKey) return line
      const imeis = [
        ...(line.imeis ?? []),
        { imei1: handset.imei1, imei2: handset.imei2 },
      ]
      return { ...line, imeis, quantity: String(imeis.length) }
    }),
  }
}

/** The amounts on a bill, worked out the way the server does. */
export function counterTotals(
  bill: CounterBill,
  tax: {
    region: SupplyRegion
    placeOfSupply: string
    companyState: string
    chargesGst: boolean
    taxMode: TaxMode
    roundOff: boolean
  },
) {
  const lines = bill.lines.map((line) =>
    computeVoucherLine(
      tax.chargesGst ? line : { ...line, gstRate: '0.00' },
      tax.region,
      tax.placeOfSupply,
      tax.taxMode,
      tax.companyState,
    ),
  )
  const sundry = { freight: '0', packing: '0', roundOff: '0' }
  const billDiscount = new Decimal(
    resolveBillDiscount(
      bill.billDiscountMode,
      bill.billDiscount || '0',
      computeVoucherTotals(lines, sundry).grandTotal,
    ),
  ).toFixed(2)
  const exact = new Decimal(
    computeVoucherTotals(lines, { ...sundry, billDiscount }).grandTotal,
  )
  const roundOff = tax.roundOff
    ? exact.toDecimalPlaces(0).minus(exact).toFixed(2)
    : '0.00'
  return {
    lines,
    billDiscount,
    roundOff,
    totals: computeVoucherTotals(lines, { ...sundry, billDiscount, roundOff }),
  }
}

export type CounterProblem = {
  message: string
  /** Where the counter should put the cursor. */
  at:
    | 'scan'
    | 'quantity'
    | 'rate'
    | 'discount'
    | 'imei'
    | 'bill'
    | 'payment'
    | 'customer'
  lineKey?: string
}

/** GST rules want an unregistered buyer's address on a bill above this. */
export function needsAddress(total: string) {
  return new Decimal(total).gt(50000)
}

const isNumber = (value: string) => /^(\d+(\.\d*)?|\.\d+)$/.test(value.trim())

/** The first thing to put right before the bill can be saved, if any. */
export function findCounterProblem(
  bill: CounterBill,
  check: {
    total: string
    due: string
    paymentError: string | null
    tracksImei: (itemId: string) => boolean
    /** Null when the customer is a walk-in. */
    customer: { name: string; gstin: string | null; hasAddress: boolean } | null
  },
): CounterProblem | null {
  if (bill.lines.length === 0) {
    return { at: 'scan', message: 'Add at least one item.' }
  }
  for (const line of bill.lines) {
    const at = { lineKey: line.key }
    if (!isNumber(line.quantity) || new Decimal(line.quantity).lte(0)) {
      return {
        ...at,
        at: 'quantity',
        message: `${line.itemName}: enter a quantity.`,
      }
    }
    if (!isNumber(line.rate)) {
      return { ...at, at: 'rate', message: `${line.itemName}: enter a rate.` }
    }
    if (
      line.discountPercent.trim() !== '' &&
      (!isNumber(line.discountPercent) ||
        new Decimal(line.discountPercent).gt(100))
    ) {
      return {
        ...at,
        at: 'discount',
        message: `${line.itemName}: enter a discount between 0 and 100.`,
      }
    }
    if (
      check.tracksImei(line.itemId) &&
      !new Decimal(line.quantity).eq(line.imeis?.length ?? 0)
    ) {
      return {
        ...at,
        at: 'imei',
        message: `${line.itemName}: choose the IMEI of every phone.`,
      }
    }
  }
  if (bill.billDiscount.trim() !== '' && !isNumber(bill.billDiscount)) {
    return { at: 'bill', message: 'Enter the bill discount in numbers only.' }
  }
  const total = new Decimal(check.total)
  if (total.isNegative()) {
    return { at: 'bill', message: 'The discount is more than the bill.' }
  }
  if (total.isZero()) {
    return {
      at: 'rate',
      lineKey: bill.lines[0].key,
      message: 'The bill total is zero. Enter a rate.',
    }
  }
  if (check.paymentError) return { at: 'payment', message: check.paymentError }
  if (!check.customer && new Decimal(check.due).gt(0)) {
    return {
      at: 'customer',
      message: 'Pick a customer to keep a balance due.',
    }
  }
  if (
    needsAddress(check.total) &&
    !check.customer?.gstin &&
    !check.customer?.hasAddress
  ) {
    return {
      at: 'customer',
      message: check.customer
        ? `Bills above ₹50,000 need an address for ${check.customer.name}.`
        : 'Bills above ₹50,000 need the customer’s name and address.',
    }
  }
  return null
}
