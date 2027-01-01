import { describe, expect, test } from 'vitest'

import {
  appendItemLines,
  duplicateLine,
  insertLineAbove,
  moveLine,
} from './line-rows.ts'
import { emptyVoucherLine } from './voucher-math.ts'

const filled = (itemId: string, quantity = '1') => ({
  ...emptyVoucherLine(),
  itemId,
  quantity,
})
const ids = (lines: Array<{ itemId: string }>) => lines.map((l) => l.itemId)

describe('bill line rows', () => {
  test('a duplicate sits below its line and takes no handsets with it', () => {
    const phone = { ...filled('phone', '2'), imeis: [{ imei1: '1' }] }
    const next = duplicateLine([phone, filled('cover')], phone.key)
    expect(ids(next)).toEqual(['phone', 'phone', 'cover'])
    expect(next[1].key).not.toBe(phone.key)
    expect(next[1].quantity).toBe('2')
    expect(next[1].imeis).toEqual([])
    expect(next[0].imeis).toHaveLength(1)
  })

  test('a blank row is put above the chosen one', () => {
    const cover = filled('cover')
    const blank = emptyVoucherLine()
    const next = insertLineAbove([filled('phone'), cover], cover.key, blank)
    expect(ids(next)).toEqual(['phone', '', 'cover'])
  })

  test('a line moves one place and stops at the ends', () => {
    const lines = [filled('a'), filled('b')]
    expect(ids(moveLine(lines, lines[1].key, -1))).toEqual(['b', 'a'])
    expect(moveLine(lines, lines[0].key, -1)).toBe(lines)
    expect(moveLine(lines, lines[1].key, 1)).toBe(lines)
  })

  test('items added together fill the empty rows and keep one spare', () => {
    const next = appendItemLines(
      [filled('a'), emptyVoucherLine()],
      [filled('b', '3'), filled('c')],
      () => emptyVoucherLine(),
    )
    expect(ids(next)).toEqual(['a', 'b', 'c', ''])
    expect(next[1].quantity).toBe('3')
  })
})
