import { createFileRoute } from '@tanstack/react-router'

import { CashBankAccountPage } from '#/features/banking/components/bank-accounts-panel.tsx'

export const Route = createFileRoute('/app/bank-accounts/$accountId')({
  component: BankAccountRoute,
})

function BankAccountRoute() {
  const { accountId } = Route.useParams()
  return <CashBankAccountPage accountId={accountId} key={accountId} />
}
