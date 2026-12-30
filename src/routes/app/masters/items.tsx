import { createFileRoute, useParams } from '@tanstack/react-router'
import { z } from 'zod'

import { ItemsPanel } from '#/features/inventory/components/items-panel.tsx'

const searchSchema = z.object({
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/masters/items')({
  validateSearch: searchSchema,
  component: ItemsRoute,
})

// The list stays in place while `$itemId` changes, so it keeps its search
// and scroll position.
function ItemsRoute() {
  const { new: createOpen = false } = Route.useSearch()
  const { itemId } = useParams({ strict: false })
  const navigate = Route.useNavigate()
  return (
    <ItemsPanel
      createOpen={createOpen}
      itemId={itemId}
      onCreateOpenChange={(open) =>
        void navigate({
          to: '.',
          replace: true,
          search: { new: open || undefined },
        })
      }
    />
  )
}
