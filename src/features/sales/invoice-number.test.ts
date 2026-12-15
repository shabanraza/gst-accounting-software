import { describe, expect, test } from 'vitest'

import {
  InvalidInvoiceNumberError,
  parseInvoiceNumber,
  parseSeries,
} from '#/features/sales/invoice-number.ts'

describe('parseSeries', () => {
  test('keeps a short prefix, upper-cased', () => {
    expect(parseSeries(' exp ')).toBe('EXP')
    expect(parseSeries('EXP/26')).toBe('EXP/26')
  })

  test('refuses a prefix that leaves no room for the number', () => {
    expect(() => parseSeries('A'.repeat(12))).toThrow(InvalidInvoiceNumberError)
    expect(parseSeries('A'.repeat(11))).toBe('A'.repeat(11))
  })

  test('refuses spaces and other characters, and an empty prefix', () => {
    for (const bad of ['', '  ', 'EX P', 'EX_P', 'EX#']) {
      expect(() => parseSeries(bad)).toThrow(InvalidInvoiceNumberError)
    }
  })
})

describe('parseInvoiceNumber', () => {
  test('keeps a number that follows GST Rule 46', () => {
    expect(parseInvoiceNumber('EXP/26-27/077')).toBe('EXP/26-27/077')
    expect(parseInvoiceNumber('INV-0001')).toBe('INV-0001')
  })

  test('trims surrounding spaces', () => {
    expect(parseInvoiceNumber('  A-12  ')).toBe('A-12')
  })

  test('refuses more than 16 characters', () => {
    expect(() => parseInvoiceNumber('A'.repeat(17))).toThrow(
      InvalidInvoiceNumberError,
    )
    expect(parseInvoiceNumber('A'.repeat(16))).toBe('A'.repeat(16))
  })

  test('refuses characters other than letters, digits, hyphen and slash', () => {
    for (const bad of ['INV 12', 'INV_12', 'INV#12', 'INV.12', 'इनवॉइस1']) {
      expect(() => parseInvoiceNumber(bad)).toThrow(InvalidInvoiceNumberError)
    }
  })

  test('refuses an empty number', () => {
    expect(() => parseInvoiceNumber('   ')).toThrow(InvalidInvoiceNumberError)
  })
})
