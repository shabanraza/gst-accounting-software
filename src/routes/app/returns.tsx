import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { ReturnsPanel } from '#/features/returns/components/returns-panel.tsx'

const searchSchema = z.object({
  mode: z.enum(['sales', 'purchase']).optional().catch(undefined),
  /** The sale or purchase to return goods from; opens the return form. */
  document: z.string().uuid().optional().catch(undefined),
  new: z.boolean().optional().catch(undefined),
})

export const Route = createFileRoute('/app/returns')({
  validateSearch: searchSchema,
  component: ReturnsRoute,
})

function ReturnsRoute() {
  const { mode = 'sales', document, new: isNew } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ReturnsPanel
      documentId={document}
      formOpen={Boolean(document || isNew)}
      mode={mode}
      onFormOpenChange={(open) =>
        void navigate({
          replace: !open,
          search: { mode, new: open || undefined },
        })
      }
      onModeChange={(next) =>
        void navigate({ replace: true, search: { mode: next } })
      }
    />
  )
}
