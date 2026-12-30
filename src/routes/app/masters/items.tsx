import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { ItemsPanel } from '#/features/inventory/components/items-panel.tsx'

const searchSchema = z.object({
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/masters/items')({
  validateSearch: searchSchema,
  component: ItemsRoute,
})

function ItemsRoute() {
  const { new: createOpen = false } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ItemsPanel
      createOpen={createOpen}
      onCreateOpenChange={(open) =>
        void navigate({ replace: true, search: { new: open || undefined } })
      }
    />
  )
}
