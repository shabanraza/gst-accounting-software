import {
  ArrowDownIcon,
  ArrowUpIcon,
  CopyIcon,
  MoreVerticalIcon,
  PlusIcon,
  Trash2Icon,
} from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu.tsx'

export type LineActions = {
  onDuplicateLine: (key: string) => void
  onInsertLine: (key: string) => void
  onMoveLine: (key: string, step: -1 | 1) => void
  onRemoveLine: (key: string) => void
}

/** What can be done to one line of a bill. */
export function LineMenu({
  lineKey,
  row,
  last,
  onDuplicateLine,
  onInsertLine,
  onMoveLine,
  onRemoveLine,
}: LineActions & { lineKey: string; row: number; last: boolean }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button
          aria-label={`Row ${row + 1} actions`}
          className="text-muted-foreground"
          size="icon"
          type="button"
          variant="ghost"
        >
          <MoreVerticalIcon />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuGroup>
          <DropdownMenuItem onSelect={() => onDuplicateLine(lineKey)}>
            <CopyIcon />
            Duplicate
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => onInsertLine(lineKey)}>
            <PlusIcon />
            Insert row above
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={row === 0}
            onSelect={() => onMoveLine(lineKey, -1)}
          >
            <ArrowUpIcon />
            Move up
          </DropdownMenuItem>
          <DropdownMenuItem
            disabled={last}
            onSelect={() => onMoveLine(lineKey, 1)}
          >
            <ArrowDownIcon />
            Move down
          </DropdownMenuItem>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuItem
            onSelect={() => onRemoveLine(lineKey)}
            variant="destructive"
          >
            <Trash2Icon />
            Delete
          </DropdownMenuItem>
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
