import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { PartiesPanel } from '#/features/parties/components/parties-panel.tsx'

const searchSchema = z.object({
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/masters/parties')({
  validateSearch: searchSchema,
  component: PartiesRoute,
})

function PartiesRoute() {
  const { new: createOpen = false } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <PartiesPanel
      createOpen={createOpen}
      onCreateOpenChange={(open) =>
        void navigate({ replace: true, search: { new: open || undefined } })
      }
    />
  )
}
