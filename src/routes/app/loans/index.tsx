import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { LoansPanel } from '#/features/banking/components/loans-panel.tsx'

const searchSchema = z.object({
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/loans/')({
  validateSearch: searchSchema,
  component: ListRoute,
})

function ListRoute() {
  const { new: createOpen = false } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <LoansPanel
      createOpen={createOpen}
      onCreateOpenChange={(open) =>
        void navigate({ replace: true, search: { new: open || undefined } })
      }
    />
  )
}
