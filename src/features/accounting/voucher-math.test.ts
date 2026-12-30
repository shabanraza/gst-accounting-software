import { describe, expect, test } from 'vitest'

import {
  addScannedItem,
  dueDateFromTerms,
  formatTotalQuantity,
  resolveRoundOff,
  spreadBillDiscount,
  lineAwaitingImei,
  computeVoucherLine,
  computeVoucherTotals,
  emptyVoucherLine,
  createEmptyVoucherLines,
  isValidStateCode,
  partySupplyDefaults,
  partyStateForRegion,
  resolvePlaceOfSupply,
  resolveStateCode,
} from '#/features/accounting/voucher-math.ts'

describe('voucher math', () => {
  test('computes exclusive tax after item discount', () => {
    const line = computeVoucherLine(
      {
        ...emptyVoucherLine(),
        quantity: '10',
        rate: '100.00',
        discountPercent: '10',
        gstRate: '18.00',
      },
      'local',
      '27',
      'exclusive',
      '27',
    )

    expect(line.grossAmount).toBe('1000.00')
    expect(line.discountAmount).toBe('100.00')
    expect(line.taxableAmount).toBe('900.00')
    expect(line.cgstAmount).toBe('81.00')
    expect(line.sgstAmount).toBe('81.00')
    expect(line.lineTotal).toBe('1062.00')
  })

  test('back-calculates taxable from tax-inclusive rate', () => {
    const line = computeVoucherLine(
      {
        ...emptyVoucherLine(),
        quantity: '1',
        rate: '118.00',
        discountPercent: '0',
        gstRate: '18.00',
      },
      'central',
      '24',
      'inclusive',
      '27',
    )

    expect(line.taxableAmount).toBe('100.00')
    expect(line.igstAmount).toBe('18.00')
    expect(line.lineTotal).toBe('118.00')
  })

  test('an inclusive price splits into equal halves that add back to the price', () => {
    const line = computeVoucherLine(
      {
        ...emptyVoucherLine(),
        quantity: '1',
        rate: '100.00',
        discountPercent: '0',
        gstRate: '0.25',
      },
      'local',
      '27',
      'inclusive',
      '27',
    )

    expect(line.cgstAmount).toBe('0.12')
    expect(line.sgstAmount).toBe('0.12')
    expect(line.taxableAmount).toBe('99.76')
    expect(line.lineTotal).toBe('100.00')
  })

  test('adds bill-level discount into totals', () => {
    const line = computeVoucherLine(
      {
        ...emptyVoucherLine(),
        quantity: '1',
        rate: '100.00',
        gstRate: '0.00',
      },
      'local',
      '27',
      'exclusive',
      '27',
    )

    const totals = computeVoucherTotals([line], {
      freight: '20.00',
      packing: '0.00',
      roundOff: '0.00',
      billDiscount: '10.00',
    })

    expect(totals.sundryTotal).toBe('10.00')
    expect(totals.grandTotal).toBe('110.00')
  })

  test('a reverse charge bill totals the value only; the GST stays shown but is ours to pay', () => {
    const line = computeVoucherLine(
      {
        ...emptyVoucherLine(),
        quantity: '10',
        rate: '80.00',
        gstRate: '5.00',
      },
      'central',
      '24',
      'exclusive',
      '27',
    )

    const totals = computeVoucherTotals(
      [line],
      { freight: '100.00', packing: '0.00', roundOff: '0.00' },
      { reverseCharge: true },
    )

    expect(totals.igstAmount).toBe('40.00')
    expect(totals.grandTotal).toBe('900.00')
  })

  test('creates a spreadsheet of empty rows', () => {
    const rows = createEmptyVoucherLines(5)
    expect(rows).toHaveLength(5)
    expect(rows.every((row) => row.itemId === '')).toBe(true)
  })

  test('an other-state party defaults to IGST with the party state as place of supply', () => {
    expect(partySupplyDefaults('27', '02')).toEqual({
      region: 'central',
      placeOfSupply: '27',
    })
  })

  test('a same-state party defaults to local supply in the company state', () => {
    expect(partySupplyDefaults('27', '27')).toEqual({
      region: 'local',
      placeOfSupply: '27',
    })
  })

  test('resolves place of supply for local supply from company state', () => {
    expect(
      resolvePlaceOfSupply({
        region: 'local',
        selectedPlaceOfSupply: '',
        partyStateCode: '24',
        companyStateCode: '27',
      }),
    ).toBe('27')
  })

  test('falls back to party state when place of supply is empty for IGST', () => {
    expect(
      resolvePlaceOfSupply({
        region: 'central',
        selectedPlaceOfSupply: '',
        partyStateCode: '24',
        companyStateCode: '27',
      }),
    ).toBe('24')
  })

  test('does not invent a state when the company state is missing', () => {
    expect(
      resolvePlaceOfSupply({
        region: 'local',
        selectedPlaceOfSupply: '',
        partyStateCode: '',
        companyStateCode: '',
      }),
    ).toBe('')
  })

  test('does not substitute a fake state for inter-state supply to the home state', () => {
    expect(partyStateForRegion('central', '27', '27')).toBe('')
    expect(partyStateForRegion('central', '24', '27')).toBe('24')
    expect(partyStateForRegion('local', '24', '27')).toBe('27')
  })

  test('resolveStateCode picks the first valid two-digit code', () => {
    expect(resolveStateCode('', '2', '27')).toBe('27')
    expect(isValidStateCode('27')).toBe(true)
    expect(isValidStateCode('')).toBe(false)
  })
})

describe('addScannedItem', () => {
  const scanned = {
    itemId: 'item-1',
    itemName: 'Biscuits',
    hsnCode: '1905',
    gstRate: '18.00',
    unit: 'Nos',
    uqc: 'NOS',
    rate: '10.00',
    godownName: 'Main',
  }

  test('fills the first empty line with one of the scanned item', () => {
    const lines = createEmptyVoucherLines(1, 'Main')

    const next = addScannedItem(lines, scanned)

    expect(next).toHaveLength(1)
    expect(next[0]).toMatchObject({ ...scanned, quantity: '1' })
    expect(next[0]?.key).toBe(lines[0]?.key)
  })

  test('adds one to the quantity when the item is already on the bill', () => {
    const lines = addScannedItem(createEmptyVoucherLines(1, 'Main'), scanned)

    const next = addScannedItem(addScannedItem(lines, scanned), scanned)

    expect(next).toHaveLength(1)
    expect(next[0]?.quantity).toBe('3')
  })

  test('adds a new line for a different item', () => {
    const lines = addScannedItem(createEmptyVoucherLines(1, 'Main'), scanned)

    const next = addScannedItem(lines, {
      ...scanned,
      itemId: 'item-2',
      itemName: 'Tea',
    })

    expect(next.map((line) => [line.itemId, line.quantity])).toEqual([
      ['item-1', '1'],
      ['item-2', '1'],
    ])
  })

  test('keeps a line with a different unit separate', () => {
    const lines = addScannedItem(createEmptyVoucherLines(1, 'Main'), {
      ...scanned,
      unit: 'Box',
    })

    const next = addScannedItem(lines, scanned)

    expect(next.map((line) => [line.unit, line.quantity])).toEqual([
      ['Box', '1'],
      ['Nos', '1'],
    ])
  })
})

describe('lineAwaitingImei', () => {
  const line = (key: string, itemId: string, quantity: string, count = 0) => ({
    ...createEmptyVoucherLines(1, 'Main')[0],
    key,
    itemId,
    quantity,
    imeis: Array.from({ length: count }, () => ({ imei1: '1' })),
  })
  const tracked = (itemId: string) => itemId.startsWith('phone')

  test('takes the latest phone still short of numbers', () => {
    const lines = [
      line('a', 'phone-1', '1'),
      line('b', 'phone-2', '2', 1),
      line('c', 'phone-3', '1', 1),
      line('d', 'cover', '5'),
      line('e', '', '1'),
    ]
    expect(lineAwaitingImei(lines, tracked)?.key).toBe('b')
  })

  test('finds nothing when every phone is numbered', () => {
    const lines = [line('a', 'phone-1', '1', 1), line('b', 'cover', '1')]
    expect(lineAwaitingImei(lines, tracked)).toBeUndefined()
  })

  test('finds nothing on a bill without a tracked phone', () => {
    expect(lineAwaitingImei([line('a', 'cover', '1')], tracked)).toBeUndefined()
  })
})

describe('formatTotalQuantity', () => {
  const line = (itemId: string, unit: string, quantity: string) => ({
    itemId,
    unit,
    quantity,
  })

  test('adds up the lines that have an item', () => {
    expect(
      formatTotalQuantity([
        line('a', 'Nos', '2'),
        line('b', 'Nos', '3'),
        line('', '', '1'),
      ]),
    ).toBe('5 Nos')
  })

  test('keeps different units apart', () => {
    expect(
      formatTotalQuantity([
        line('a', 'Nos', '2'),
        line('b', 'Meter', '0.1'),
        line('c', 'Meter', '0.2'),
      ]),
    ).toBe('2 Nos · 0.3 Meter')
  })

  test('a blank or half-typed quantity counts as nothing', () => {
    expect(formatTotalQuantity([line('a', 'Nos', '')])).toBe('0 Nos')
    expect(formatTotalQuantity([])).toBe('0')
  })
})

describe('spreadBillDiscount', () => {
  test('shares by value, to the paisa, without passing any line', () => {
    expect(spreadBillDiscount(['8000.00', '2000.00'], '1000')).toEqual([
      '800.00',
      '200.00',
    ])
    expect(spreadBillDiscount(['1.00', '1.00', '1.00'], '1')).toEqual([
      '0.33',
      '0.34',
      '0.33',
    ])
    // An unused row must not collect the rounding.
    expect(spreadBillDiscount(['1.00', '0.00', '1.00'], '0.01')).toEqual([
      '0.01',
      '0.00',
      '0.00',
    ])
    expect(spreadBillDiscount(['10.00', '5.00'], '99')).toEqual([
      '10.00',
      '5.00',
    ])
    expect(spreadBillDiscount([], '5')).toEqual([])
  })

  test('many small lines never get a negative share', () => {
    const shares = spreadBillDiscount(Array(200).fill('1.00'), '1').map(Number)
    expect(Math.min(...shares)).toBe(0)
    expect(Math.max(...shares)).toBe(0.01)
    expect(shares.reduce((sum, share) => sum + share, 0)).toBeCloseTo(1)
  })

  test('the form taxes a line on what is left, like the server', () => {
    const line = {
      ...createEmptyVoucherLines(1, 'Main')[0],
      itemId: 'a',
      quantity: '100',
      rate: '80',
      gstRate: '5.00',
    }
    const computed = computeVoucherLine(
      line,
      'local',
      '27',
      'exclusive',
      '27',
      '800',
    )
    expect(computed.taxableAmount).toBe('7200.00')
    expect(computed.lineTotal).toBe('7560.00')
  })
})

describe('resolveRoundOff', () => {
  test('down drops the paise, up goes to the next rupee', () => {
    expect(resolveRoundOff('down', '9.99', '38690.40')).toBe('-0.40')
    expect(resolveRoundOff('up', '9.99', '38690.40')).toBe('0.60')
  })

  test('nearest goes to the closer rupee, half a rupee up', () => {
    expect(resolveRoundOff('nearest', '', '38690.40')).toBe('-0.40')
    expect(resolveRoundOff('nearest', '', '38690.60')).toBe('0.40')
    expect(resolveRoundOff('nearest', '', '10.50')).toBe('0.50')
  })

  test('a whole total needs no rounding', () => {
    expect(resolveRoundOff('down', '', '500.00')).toBe('0.00')
    expect(resolveRoundOff('up', '', '500.00')).toBe('0.00')
  })

  test('a typed amount is used as it is', () => {
    expect(resolveRoundOff('manual', '-0.25', '38690.40')).toBe('-0.25')
  })
})

describe('dueDateFromTerms', () => {
  test('adds the credit days to the bill date', () => {
    expect(dueDateFromTerms('2026-07-11', 15)).toBe('2026-07-26')
    expect(dueDateFromTerms('2026-12-20', 30)).toBe('2027-01-19')
    expect(dueDateFromTerms('2028-02-28', 1)).toBe('2028-02-29')
  })

  test('is the bill date when there are no credit days', () => {
    expect(dueDateFromTerms('2026-07-11', 0)).toBe('2026-07-11')
  })

  test('leaves a blank bill date blank', () => {
    expect(dueDateFromTerms('', 15)).toBe('')
  })
})
