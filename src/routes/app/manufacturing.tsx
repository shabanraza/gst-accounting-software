import { createFileRoute } from '@tanstack/react-router'

import { ManufacturingPanel } from '#/features/inventory/components/manufacturing-panel.tsx'

export const Route = createFileRoute('/app/manufacturing')({
  component: ManufacturingPanel,
})
