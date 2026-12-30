import { createFileRoute } from '@tanstack/react-router'

import { CashBankAccountPage } from '#/features/banking/components/bank-accounts-panel.tsx'

export const Route = createFileRoute('/app/cash-in-hand')({
  component: () => <CashBankAccountPage />,
})
