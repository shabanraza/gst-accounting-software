import { describe, expect, test } from 'vitest'

import {
  addItem,
  closeCounterBill,
  counterTotals,
  findCounterProblem,
  newCounterState,
  openCounterBill,
  patchCounterBill,
  restoreCounterState,
  scanIntoBill,
} from '#/features/sales/counter-bill.ts'

import type { CounterHandset } from '#/features/sales/counter-bill.ts'

const cover = { id: 'cover', barcode: '2000000000015', rate: '100.00' }
const phone = { id: 'phone', barcode: '', rate: '1000.00' }
const handset = (imei1: string, patch: Partial<CounterHandset> = {}) => ({
  id: imei1,
  itemId: 'phone',
  imei1,
  imei2: `${imei1}-b`,
  status: 'in_stock',
  godownName: null,
  ...patch,
})
const shop = {
  items: [cover, phone],
  handsets: [
    handset('111'),
    handset('222'),
    handset('333', { status: 'sold' }),
    handset('444', { godownName: 'Other' }),
  ],
  godownName: 'Main',
  lineFields: (item: { id: string; rate: string }) => ({
    itemId: item.id,
    itemName: item.id,
    hsnCode: '',
    gstRate: '18.00',
    unit: 'nos',
    uqc: 'NOS',
    rate: item.rate,
    godownName: 'Main',
    imeis: [],
  }),
}

function scan(state: ReturnType<typeof newCounterState>, code: string) {
  const result = scanIntoBill(state, code, shop)
  if (result.kind !== 'added') throw new Error(JSON.stringify(result))
  return patchCounterBill(state, state.activeId, { lines: result.lines })
}
const active = (state: ReturnType<typeof newCounterState>) =>
  state.bills.find((bill) => bill.id === state.activeId)!

const local = {
  region: 'local',
  placeOfSupply: '27',
  companyState: '27',
  chargesGst: true,
  taxMode: 'exclusive',
  roundOff: false,
} as const

describe('scanning at the counter', () => {
  test('a second scan of a barcode adds one more', () => {
    const state = scan(scan(newCounterState(), cover.barcode), cover.barcode)
    expect(active(state).lines).toMatchObject([
      { itemId: 'cover', quantity: '2' },
    ])
  })

  test('phones are counted by their IMEIs', () => {
    const state = scan(scan(newCounterState(), '111'), '222-b')
    expect(active(state).lines).toMatchObject([
      {
        itemId: 'phone',
        quantity: '2',
        imeis: [{ imei1: '111' }, { imei1: '222' }],
      },
    ])
  })

  test('a phone sold, elsewhere, or on any open bill is refused', () => {
    const first = scan(newCounterState(), '111')
    expect(scanIntoBill(first, '111-b', shop)).toMatchObject({
      message: 'IMEI 111-b is already on this bill.',
    })
    expect(scanIntoBill(openCounterBill(first), '111', shop)).toMatchObject({
      message: 'IMEI 111 is on bill 1.',
    })
    for (const code of ['333', '444']) {
      expect(scanIntoBill(first, code, shop)).toMatchObject({
        message: `IMEI ${code} is not in stock.`,
      })
    }
    expect(scanIntoBill(first, 'cov', shop)).toEqual({ kind: 'unknown' })
  })
})

describe('open bills', () => {
  test('survive a refresh, and bad data gives a blank bill', () => {
    const state = openCounterBill(scan(newCounterState(), '111'))
    expect(restoreCounterState(JSON.stringify(state))).toEqual(state)
    for (const raw of [null, '{', '{"bills":[]}']) {
      expect(restoreCounterState(raw).bills).toHaveLength(1)
    }
  })

  test('closing moves to the bill before, and never leaves none', () => {
    const two = openCounterBill(newCounterState())
    const one = closeCounterBill(two, two.activeId)
    expect(one.activeId).toBe(two.bills[0].id)
    expect(openCounterBill(one).bills[1].number).toBe(2)
    expect(closeCounterBill(one, one.activeId).bills).toHaveLength(1)
  })
})

describe('totals', () => {
  test('GST, bill discount and round off', () => {
    const state = scan(scan(newCounterState(), cover.barcode), '111')
    const bill = { ...active(state), billDiscount: '10.60' }
    expect(counterTotals(bill, local).totals).toMatchObject({
      taxableAmount: '1100.00',
      totalGstAmount: '198.00',
      grandTotal: '1287.40',
    })
    const rounded = counterTotals(bill, { ...local, roundOff: true })
    expect(rounded.roundOff).toBe('-0.40')
    expect(rounded.totals.grandTotal).toBe('1287.00')
    expect(
      counterTotals(
        { ...bill, billDiscount: '10', billDiscountMode: 'percent' },
        { ...local, taxMode: 'inclusive', chargesGst: false },
      ).totals.grandTotal,
    ).toBe('990.00')
  })
})

describe('checks before saving', () => {
  const check = {
    total: '1180.00',
    due: '0.00',
    paymentError: null,
    tracksImei: (itemId: string) => itemId === 'phone',
    customer: null,
  }
  const bill = active(scan(newCounterState(), '111'))

  test('a full walk-in bill is fine', () => {
    expect(findCounterProblem(bill, check)).toBeNull()
  })

  test('points at the first thing to fix', () => {
    const at = (
      patch: Partial<typeof bill>,
      checkPatch: Partial<Parameters<typeof findCounterProblem>[1]> = {},
    ) =>
      findCounterProblem({ ...bill, ...patch }, { ...check, ...checkPatch })?.at
    const line = bill.lines[0]
    expect(at({ lines: [] })).toBe('scan')
    expect(at({ lines: [{ ...line, quantity: '0' }] })).toBe('quantity')
    expect(at({ lines: [{ ...line, rate: '' }] })).toBe('rate')
    expect(at({ lines: [{ ...line, discountPercent: '101' }] })).toBe(
      'discount',
    )
    expect(at({ lines: addItem([], shop.lineFields(phone)).lines })).toBe(
      'imei',
    )
    expect(at({}, { total: '-1.00' })).toBe('bill')
    expect(at({}, { due: '10.00' })).toBe('customer')
    expect(at({}, { total: '50000.01' })).toBe('customer')
    const ravi = { name: 'Ravi', gstin: null, hasAddress: true }
    expect(at({}, { total: '60000.00', due: '10.00', customer: ravi })).toBe(
      undefined,
    )
  })
})
