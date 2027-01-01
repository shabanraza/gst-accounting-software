import * as React from 'react'

import { TableHead } from '#/components/ui/table.tsx'
import {
  columnWidth,
  parseColumnWidths,
  resizeColumn,
} from '#/features/accounting/voucher-columns.ts'
import type {
  ColumnWidths,
  VoucherColumn,
} from '#/features/accounting/voucher-columns.ts'

const STORAGE_KEY = 'voucher-column-widths-2'

/** Column widths of the voucher grid, remembered on this device. */
export function useVoucherColumnWidths() {
  const [widths, setWidths] = React.useState<ColumnWidths>({})

  React.useEffect(() => {
    setWidths(parseColumnWidths(window.localStorage.getItem(STORAGE_KEY)))
  }, [])

  function saveWidths(next: ColumnWidths) {
    setWidths(next)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }

  return [widths, saveWidths] as const
}

type VoucherColumnHeadProps = {
  column: VoucherColumn
  label: string
  widths: ColumnWidths
  onWidthsChange: (widths: ColumnWidths) => void
}

/** A grid heading whose right edge drags; a double click resets the column. */
export function VoucherColumnHead({
  column,
  label,
  widths,
  onWidthsChange,
}: VoucherColumnHeadProps) {
  const drag = React.useRef<{
    startX: number
    startWidth: number
    itemWidth: number
  } | null>(null)

  function startDrag(event: React.PointerEvent<HTMLSpanElement>) {
    const head = event.currentTarget.closest('th')
    const itemHead = head?.parentElement?.querySelector<HTMLTableCellElement>(
      'th[data-voucher-col="item"]',
    )
    if (!head || !itemHead) return
    event.preventDefault()
    event.currentTarget.setPointerCapture(event.pointerId)
    drag.current = {
      startX: event.clientX,
      startWidth: head.offsetWidth,
      itemWidth: itemHead.offsetWidth,
    }
  }

  function endDrag() {
    drag.current = null
  }

  return (
    <TableHead
      className="relative"
      data-voucher-col={column}
      style={{ width: columnWidth(widths, column) }}
    >
      {label}
      <span
        aria-label={`Resize ${label} column`}
        aria-orientation="vertical"
        className="absolute inset-y-0 right-0 w-2 cursor-col-resize touch-none transition-colors duration-(--duration-fast) hover:bg-ring active:bg-ring pointer-coarse:w-4"
        onDoubleClick={() => onWidthsChange({ ...widths, [column]: undefined })}
        onLostPointerCapture={endDrag}
        onPointerDown={startDrag}
        onPointerMove={(event) => {
          if (!drag.current) return
          const { startX, startWidth, itemWidth } = drag.current
          onWidthsChange(
            resizeColumn(widths, column, startWidth + event.clientX - startX, {
              width: startWidth,
              item: itemWidth,
            }),
          )
        }}
        role="separator"
      />
    </TableHead>
  )
}
