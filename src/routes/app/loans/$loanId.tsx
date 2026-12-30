import { createFileRoute } from '@tanstack/react-router'

import { LoanPage } from '#/features/banking/components/loans-panel.tsx'

export const Route = createFileRoute('/app/loans/$loanId')({
  component: LoanRoute,
})

function LoanRoute() {
  const { loanId } = Route.useParams()
  return <LoanPage key={loanId} loanId={loanId} />
}
