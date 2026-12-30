import type { ReactNode } from 'react'
import { ChevronDownIcon } from 'lucide-react'

import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible.tsx'

/** Rarely needed fields, folded away with a count of the ones filled in. */
export function FormSection({
  title,
  filled,
  open,
  onOpenChange,
  children,
}: {
  title: string
  filled: number
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
}) {
  return (
    <Collapsible
      className="group/section border-t pt-2"
      onOpenChange={onOpenChange}
      open={open}
    >
      <CollapsibleTrigger asChild>
        <Button
          className="-mx-2 w-[calc(100%+1rem)] justify-start px-2 font-medium"
          type="button"
          variant="ghost"
        >
          {title}
          {filled > 0 && !open ? (
            <Badge variant="secondary">{filled}</Badge>
          ) : null}
          <ChevronDownIcon className="ml-auto text-muted-foreground transition-transform group-data-[state=open]/section:rotate-180" />
        </Button>
      </CollapsibleTrigger>
      <CollapsibleContent>
        <div className="grid gap-4 pt-2 pb-1 sm:grid-cols-2">{children}</div>
      </CollapsibleContent>
    </Collapsible>
  )
}
