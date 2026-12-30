import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { PaymentsPanel } from '#/features/payments/components/payments-panel.tsx'

const searchSchema = z.object({
  mode: z.enum(['receipts', 'payments']).optional().catch(undefined),
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/payments')({
  validateSearch: searchSchema,
  component: PaymentsRoute,
})

function PaymentsRoute() {
  const { mode, new: createOpen = false } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <PaymentsPanel
      createOpen={createOpen}
      mode={mode ?? 'receipts'}
      onCreateOpenChange={(open) =>
        void navigate({
          replace: true,
          search: { mode, new: open || undefined },
        })
      }
      onModeChange={(next) =>
        void navigate({ replace: true, search: { mode: next } })
      }
    />
  )
}
