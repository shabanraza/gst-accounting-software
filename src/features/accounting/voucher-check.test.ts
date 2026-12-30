import { describe, expect, it } from 'vitest'

import {
  checkVoucher,
  hasVoucherProblems,
  stockForLines,
} from '#/features/accounting/voucher-check.ts'

const line = (overrides = {}) => ({
  key: 'a',
  itemId: 'item',
  quantity: '2',
  rate: '100',
  discountPercent: '0',
  imeis: [],
  ...overrides,
})

const voucher = (overrides = {}) => ({
  isSales: true,
  partyId: 'party',
  supplierBillNumber: '',
  charges: {
    freight: '0.00',
    packing: '',
    billDiscount: '0',
    roundOff: '-0.4',
  },
  placeOfSupplyProblem: undefined,
  lines: [line(), line({ key: 'blank', itemId: '' })],
  tracksImei: () => false,
  ...overrides,
})

describe('checkVoucher', () => {
  it('passes a complete sale and ignores the blank last row', () => {
    expect(hasVoucherProblems(checkVoucher(voucher()))).toBe(false)
  })

  it('lists every wrong field at once', () => {
    const problems = checkVoucher(
      voucher({
        isSales: false,
        partyId: '',
        charges: {
          freight: '-',
          packing: '',
          billDiscount: '',
          roundOff: '',
        },
        placeOfSupplyProblem: 'Select a state.',
        lines: [
          line({ quantity: '0', rate: 'x' }),
          line({ key: 'b', discountPercent: '120' }),
        ],
      }),
    )
    expect(problems).toEqual({
      party: 'Select a supplier.',
      supplierBillNumber: 'Enter the bill no. printed on the bill.',
      placeOfSupply: 'Select a state.',
      charges: true,
      lines: {
        a: {
          quantity: 'Enter a quantity above 0.',
          rate: 'Enter a rate above 0.',
        },
        b: { discountPercent: 'Discount must be 0 to 100%.' },
      },
    })
  })

  it('asks for an item when every row is blank', () => {
    expect(
      checkVoucher(voucher({ lines: [line({ itemId: '' })] })).lines,
    ).toEqual({ a: { item: 'Select an item.' } })
  })

  it('needs one IMEI for each handset sold, and no more than bought', () => {
    const imeis = [{ imei1: '1' }]
    const tracksImei = () => true
    expect(
      checkVoucher(voucher({ tracksImei, lines: [line({ imeis })] })).lines,
    ).toEqual({ a: { imei: 'Choose the IMEI of every handset.' } })
    expect(
      checkVoucher(
        voucher({
          isSales: false,
          supplierBillNumber: 'B-1',
          tracksImei,
          lines: [line({ imeis })],
        }),
      ).lines,
    ).toEqual({})
  })
})

describe('stockForLines', () => {
  const available = new Map([
    ['item', '5'],
    ['other', '1.5'],
  ])

  it('adds up lines of the same item before comparing', () => {
    expect(
      stockForLines(
        [line({ quantity: '3' }), line({ key: 'b', quantity: '3' })],
        available,
      ),
    ).toEqual({
      a: { available: '5', short: true },
      b: { available: '5', short: true },
    })
  })

  it('allows exactly what is left and skips items without stock', () => {
    expect(
      stockForLines(
        [
          line({ quantity: '5' }),
          line({ key: 'b', itemId: 'service' }),
          line({ key: 'c', itemId: 'other', quantity: '' }),
        ],
        available,
      ),
    ).toEqual({
      a: { available: '5', short: false },
      c: { available: '1.5', short: false },
    })
  })
})

describe('extras of a line', () => {
  const problemsOf = (overrides: object, tracksImei = false) =>
    checkVoucher(
      voucher({ lines: [line(overrides)], tracksImei: () => tracksImei }),
    ).lines.a

  it('takes a rupee discount up to the value of the line', () => {
    const rupees = { discountMode: 'amount' }
    expect(problemsOf({ ...rupees, discountPercent: '200' })).toBeUndefined()
    expect(
      problemsOf({ ...rupees, discountPercent: '201' })?.discountPercent,
    ).toBe('Discount is more than the line is worth.')
  })

  it('wants a readable free quantity, and none for handsets', () => {
    expect(problemsOf({ freeQuantity: '1' })).toBeUndefined()
    expect(problemsOf({ freeQuantity: '-1' })?.freeQuantity).toBeTruthy()
    expect(
      problemsOf(
        { freeQuantity: '1', imeis: [{ imei1: '1' }, { imei1: '2' }] },
        true,
      )?.freeQuantity,
    ).toBeTruthy()
  })

  it('counts free goods as taken from stock', () => {
    const stock = stockForLines(
      [line({ quantity: '9', freeQuantity: '2' })],
      new Map([['item', '10']]),
    )
    expect(stock.a?.short).toBe(true)
  })
})
