import { createFileRoute } from '@tanstack/react-router'

import { ExpiryPanel } from '#/features/inventory/components/expiry-panel.tsx'

export const Route = createFileRoute('/app/expiry')({
  component: ExpiryPanel,
})
