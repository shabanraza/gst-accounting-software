import { EllipsisIcon } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu.tsx'

export type RowAction = {
  label: string
  icon?: LucideIcon
  onSelect: () => void
  destructive?: boolean
  disabled?: boolean
}

/** Falsy entries are skipped, so callers can write `canEdit && {…}`. */
export type RowActions = Array<RowAction | false | null | undefined>

/** The "⋯" menu. Destructive actions sit last, under a rule. */
export function RowMenu({
  actions,
  label,
  size = 'icon',
  variant = 'ghost',
}: {
  actions: RowActions
  /** Says what the menu is for, such as "Actions for INV-12". */
  label: string
  size?: 'icon' | 'icon-lg'
  variant?: 'ghost' | 'outline'
}) {
  const items = actions.filter((action): action is RowAction => Boolean(action))
  if (items.length === 0) return null
  const plain = items.filter((action) => !action.destructive)
  const destructive = items.filter((action) => action.destructive)

  const item = (action: RowAction) => {
    const Icon = action.icon
    return (
      <DropdownMenuItem
        disabled={action.disabled}
        key={action.label}
        onSelect={action.onSelect}
        variant={action.destructive ? 'destructive' : 'default'}
      >
        {Icon ? <Icon /> : null}
        {action.label}
      </DropdownMenuItem>
    )
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button aria-label={label} size={size} type="button" variant={variant}>
          <EllipsisIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-auto min-w-44">
        {plain.map(item)}
        {plain.length > 0 && destructive.length > 0 ? (
          <DropdownMenuSeparator />
        ) : null}
        {destructive.map(item)}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
