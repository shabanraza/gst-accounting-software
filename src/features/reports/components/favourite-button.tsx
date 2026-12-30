import { StarIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { cn } from '#/lib/utils.ts'

export function FavouriteButton({
  title,
  selected,
  onToggle,
}: {
  title: string
  selected: boolean
  onToggle: () => void
}) {
  return (
    <Button
      aria-label={`Favourite ${title}`}
      aria-pressed={selected}
      className="text-muted-foreground aria-pressed:text-primary"
      onClick={onToggle}
      size="icon-lg"
      type="button"
      variant="ghost"
    >
      <StarIcon className={cn(selected && 'fill-current')} />
    </Button>
  )
}
