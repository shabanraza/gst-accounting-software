import { describe, expect, test } from 'vitest'

import {
  gridMinWidth,
  parseColumnWidths,
  resizeColumn,
} from './voucher-columns.ts'

describe('resizeColumn', () => {
  test('takes the room for a stretched column from the item column', () => {
    const start = { width: 96, item: 300 }
    expect(resizeColumn({}, 'rate', 180, start)).toEqual({
      rate: 180,
      item: 216,
    })
    // Dragging back hands the room back.
    expect(resizeColumn({ item: 216 }, 'rate', 96, start)).toEqual({
      rate: 96,
      item: 300,
    })
  })

  test('keeps a column wide enough to use, and on the screen', () => {
    const start = { width: 96, item: 260 }
    expect(resizeColumn({}, 'qty', 3, start).qty).toBe(40)
    expect(resizeColumn({}, 'item', 10, start).item).toBe(120)
    expect(resizeColumn({}, 'total', 9000, start)).toEqual({
      total: 600,
      item: 120,
    })
  })
})

describe('gridMinWidth', () => {
  test('grows with a stretched column so the others keep their size', () => {
    const base = gridMinWidth({}, ['item', 'rate', 'total'])
    const wide = gridMinWidth({ rate: 228 }, ['item', 'rate', 'total'])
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
