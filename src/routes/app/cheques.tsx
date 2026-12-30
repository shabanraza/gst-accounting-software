import { createFileRoute } from '@tanstack/react-router'

import { ChequesPanel } from '#/features/banking/components/cheques-panel.tsx'

export const Route = createFileRoute('/app/cheques')({
  component: ChequesPanel,
})
