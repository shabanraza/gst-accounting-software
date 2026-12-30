import { createFileRoute, useParams } from '@tanstack/react-router'
import { z } from 'zod'

import { PartiesPanel } from '#/features/parties/components/parties-panel.tsx'

const searchSchema = z.object({
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/masters/parties')({
  validateSearch: searchSchema,
  component: PartiesRoute,
})

// The list stays in place while `$partyId` changes, so it keeps its search
// and scroll position.
function PartiesRoute() {
  const { new: createOpen = false } = Route.useSearch()
  const { partyId } = useParams({ strict: false })
  const navigate = Route.useNavigate()
  return (
    <PartiesPanel
      createOpen={createOpen}
      onCreateOpenChange={(open) =>
        void navigate({
          to: '.',
          replace: true,
          search: { new: open || undefined },
        })
      }
      partyId={partyId}
    />
  )
}
