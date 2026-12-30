import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { BankAccountsPanel } from '#/features/banking/components/bank-accounts-panel.tsx'

const searchSchema = z.object({
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/bank-accounts/')({
  validateSearch: searchSchema,
  component: ListRoute,
})

function ListRoute() {
  const { new: createOpen = false } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <BankAccountsPanel
      createOpen={createOpen}
      onCreateOpenChange={(open) =>
        void navigate({ replace: true, search: { new: open || undefined } })
      }
    />
  )
}
