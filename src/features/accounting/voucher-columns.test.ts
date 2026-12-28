import { describe, expect, test } from 'vitest'

import {
  gridMinWidth,
  parseColumnWidths,
  resizeColumn,
} from './voucher-columns.ts'

describe('resizeColumn', () => {
  test('stretches one column and holds the item column still', () => {
    expect(resizeColumn({}, 'rate', 180, 260)).toEqual({ rate: 180, item: 260 })
    expect(resizeColumn({ item: 300 }, 'rate', 180, 260)).toEqual({
      rate: 180,
      item: 300,
    })
  })

  test('keeps a column wide enough to use, and on the screen', () => {
    expect(resizeColumn({}, 'qty', 3, 260).qty).toBe(40)
    expect(resizeColumn({}, 'item', 10, 260).item).toBe(120)
    expect(resizeColumn({}, 'total', 9000, 260).total).toBe(600)
  })
})

describe('gridMinWidth', () => {
  test('grows with a stretched column so the others keep their size', () => {
    const base = gridMinWidth({}, ['item', 'rate', 'total'])
    const wide = gridMinWidth({ rate: 196 }, ['item', 'rate', 'total'])
    expect(wide - base).toBe(100)
  })
})

describe('parseColumnWidths', () => {
  test('reads saved widths and ignores anything else', () => {
    expect(parseColumnWidths('{"rate":180,"nope":5,"qty":"x"}')).toEqual({
      rate: 180,
    })
    expect(parseColumnWidths('not json')).toEqual({})
    expect(parseColumnWidths('null')).toEqual({})
    expect(parseColumnWidths(null)).toEqual({})
  })
})
