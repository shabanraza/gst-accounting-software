import { createFileRoute } from '@tanstack/react-router'

import { CounterBillingPage } from '#/features/sales/components/counter-billing-page.tsx'

export const Route = createFileRoute('/app/sales/counter')({
  component: CounterBillingPage,
})
