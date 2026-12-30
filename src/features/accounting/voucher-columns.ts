/** Widths in px of the voucher grid's columns before anyone stretches them. */
const DEFAULT_WIDTHS = {
  item: 148,
  qty: 72,
  unit: 76,
  rate: 96,
  disc: 92,
  // Fits ₹99,99,99,999.99.
  taxable: 136,
  gst: 136,
  total: 136,
}

const ACTIONS_WIDTH = 40
const MAX_WIDTH = 600

export type VoucherColumn = keyof typeof DEFAULT_WIDTHS
export type ColumnWidths = Partial<Record<VoucherColumn, number>>

const columns = Object.keys(DEFAULT_WIDTHS) as Array<VoucherColumn>

function clampWidth(column: VoucherColumn, width: number) {
  const min = column === 'item' ? 120 : 40
  return Math.round(Math.min(Math.max(width, min), MAX_WIDTH))
}

/**
 * The widths after dragging one column. The item column normally takes up the
 * slack; it is held at `itemWidth` so only the dragged column moves.
 */
export function resizeColumn(
  widths: ColumnWidths,
  column: VoucherColumn,
  width: number,
  itemWidth: number,
): ColumnWidths {
  return {
    ...widths,
    item: widths.item ?? clampWidth('item', itemWidth),
    [column]: clampWidth(column, width),
  }
}

/** Below this the grid scrolls sideways instead of squeezing its columns. */
export function gridMinWidth(
  widths: ColumnWidths,
  shown: Array<VoucherColumn>,
): number {
  return shown.reduce(
    (sum, column) => sum + (widths[column] ?? DEFAULT_WIDTHS[column]),
    ACTIONS_WIDTH,
  )
}

export function columnWidth(widths: ColumnWidths, column: VoucherColumn) {
  // Unset, the item column fills whatever room is left.
  return (
    widths[column] ?? (column === 'item' ? undefined : DEFAULT_WIDTHS[column])
  )
}

export function parseColumnWidths(raw: string | null): ColumnWidths {
  if (!raw) return {}
  try {
    const saved = JSON.parse(raw) as Record<string, unknown> | null
    const widths: ColumnWidths = {}
    for (const column of columns) {
      const width = saved?.[column]
      if (typeof width === 'number' && Number.isFinite(width)) {
        widths[column] = clampWidth(column, width)
      }
    }
    return widths
  } catch {
    return {}
  }
}
