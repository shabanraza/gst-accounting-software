import * as React from 'react'
import { SlidersHorizontalIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuCheckboxItem,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu.tsx'
import type { VoucherColumn } from '#/features/accounting/voucher-columns.ts'

const STORAGE_KEY = 'voucher-hidden-columns'

/** The columns a business may not want to see. */
export const OPTIONAL_COLUMNS = ['unit', 'disc', 'taxable'] as const
export type OptionalColumn = (typeof OPTIONAL_COLUMNS)[number]

const isOptional = (value: unknown): value is OptionalColumn =>
  OPTIONAL_COLUMNS.includes(value as OptionalColumn)

/** Columns switched off on this device. */
export function useHiddenColumns() {
  const [hidden, setHidden] = React.useState<Array<OptionalColumn>>([])

  React.useEffect(() => {
    try {
      const saved: unknown = JSON.parse(
        window.localStorage.getItem(STORAGE_KEY) ?? '[]',
      )
      if (Array.isArray(saved)) setHidden(saved.filter(isOptional))
    } catch {
      setHidden([])
    }
  }, [])

  function toggle(column: OptionalColumn) {
    const next = hidden.includes(column)
      ? hidden.filter((entry) => entry !== column)
      : [...hidden, column]
    setHidden(next)
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next))
  }

  return [hidden, toggle] as const
}

export function ColumnChooser({
  columns,
  hidden,
  locked,
  onToggle,
}: {
  columns: Array<{ column: VoucherColumn; label: string }>
  hidden: Array<OptionalColumn>
  /** Columns in use on this bill. */
  locked: Partial<Record<VoucherColumn, boolean>>
  onToggle: (column: OptionalColumn) => void
}) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label="Choose columns"
          size="icon"
          type="button"
          variant="ghost"
        >
          <SlidersHorizontalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          {columns.map(({ column, label }) =>
            isOptional(column) ? (
              <DropdownMenuCheckboxItem
                checked={!hidden.includes(column)}
                disabled={locked[column]}
                key={column}
                onCheckedChange={() => onToggle(column)}
              >
                {label}
              </DropdownMenuCheckboxItem>
            ) : null,
          )}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
