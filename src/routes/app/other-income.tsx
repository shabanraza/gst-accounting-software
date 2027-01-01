import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { OtherIncomePanel } from '#/features/other-income/components/other-income-panel.tsx'

const searchSchema = z.object({
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/other-income')({
  validateSearch: searchSchema,
  component: OtherIncomeRoute,
})

function OtherIncomeRoute() {
  const { new: createOpen = false } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <OtherIncomePanel
      createOpen={createOpen}
      onCreateOpenChange={(open) =>
        void navigate({ replace: true, search: { new: open || undefined } })
      }
    />
  )
}
