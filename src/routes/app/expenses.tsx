import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { ExpensesPanel } from '#/features/expenses/components/expenses-panel.tsx'

const searchSchema = z.object({
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/expenses')({
  validateSearch: searchSchema,
  component: ExpensesRoute,
})

function ExpensesRoute() {
  const { new: createOpen = false } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ExpensesPanel
      createOpen={createOpen}
      onCreateOpenChange={(open) =>
        void navigate({ replace: true, search: { new: open || undefined } })
      }
    />
  )
}
