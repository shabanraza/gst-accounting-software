import * as React from 'react'
import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import Decimal from 'decimal.js'
import {
  ArrowLeftIcon,
  ChevronRightIcon,
  HandCoinsIcon,
  MoreHorizontalIcon,
  PlusIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import { Card, CardContent } from '#/components/ui/card.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import {
  getFormErrorMessage,
  toastActionError,
} from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  LoanDialog,
  LoanEntryDialog,
} from '#/features/banking/components/cash-bank-dialogs.tsx'
import {
  ConfirmDialog,
  useRefreshCashBank,
} from '#/features/banking/components/cash-bank-form.tsx'
import {
  ListEmpty,
  ListError,
  ListLoading,
  SummaryStrip,
} from '#/features/banking/components/list-states.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { LoanStatementRow } from '#/features/banking/cash-bank-service.ts'
import type { LoanEntryMode } from '#/features/banking/components/cash-bank-dialogs.tsx'

function useLoans() {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  return useQuery(
    trpc.cashBank.loans.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
}

export function LoansPanel({
  createOpen,
  onCreateOpenChange,
}: {
  createOpen: boolean
  onCreateOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const { capabilities } = useWorkspace()
  const canPost = capabilities.includes('post_voucher')
  const query = useLoans()
  const loans = query.data
  const total = (pick: (loan: NonNullable<typeof loans>[number]) => string) =>
    loans
      ?.reduce((sum, loan) => sum.plus(pick(loan)), new Decimal(0))
      .toFixed(2)
  const addButton = canPost ? (
    <Button onClick={() => onCreateOpenChange(true)}>
      <PlusIcon data-icon="inline-start" />
      Add loan
    </Button>
  ) : null

  return (
    <WorkspacePage actions={addButton} title="Loan accounts">
      <SummaryStrip
        figures={[
          { label: 'Still to repay', value: total((loan) => loan.balance) },
          {
            label: 'Principal paid',
            value: total((loan) => loan.principalPaid),
          },
          { label: 'Interest paid', value: total((loan) => loan.interestPaid) },
        ]}
      />
      <Card className="gap-0 overflow-hidden py-0">
        <CardContent className="p-0">
          {query.isError ? (
            <ListError
              message={getFormErrorMessage(
                query.error,
                'Loans could not be loaded',
              )}
              onRetry={() => void query.refetch()}
            />
          ) : !loans ? (
            <ListLoading rows={3} />
          ) : loans.length === 0 ? (
            <ListEmpty icon={HandCoinsIcon} title="No loans yet">
              {addButton}
            </ListEmpty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Loan</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Interest rate
                  </TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Term
                  </TableHead>
                  <TableHead className="hidden text-right md:table-cell">
                    Interest paid
                  </TableHead>
                  <TableHead className="text-right">Still to repay</TableHead>
                  <TableHead className="w-0 pr-4">
                    <span className="sr-only">Open</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {loans.map((loan) => (
                  <TableRow
                    className="cursor-pointer"
                    key={loan.id}
                    onClick={() =>
                      void navigate({
                        to: '/app/loans/$loanId',
                        params: { loanId: loan.id },
                      })
                    }
                  >
                    <TableCell className="max-w-48 pl-4">
                      <Link
                        className="block truncate font-medium underline-offset-4 hover:underline"
                        onClick={(event) => event.stopPropagation()}
                        params={{ loanId: loan.id }}
                        to="/app/loans/$loanId"
                      >
                        {loan.name}
                      </Link>
                      <span className="block truncate text-xs text-muted-foreground">
                        {loan.lender}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                      {loan.interestRate ? `${loan.interestRate}%` : '—'}
                    </TableCell>
                    <TableCell className="hidden text-right tabular-nums sm:table-cell">
                      {loan.termMonths ? `${loan.termMonths} months` : '—'}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono tabular-nums md:table-cell">
                      {formatInr(loan.interestPaid)}
                    </TableCell>
                    <TableCell className="text-right font-mono font-medium tabular-nums">
                      {formatInr(loan.balance)}
                    </TableCell>
                    <TableCell className="pr-4 text-muted-foreground">
                      <ChevronRightIcon aria-hidden className="size-4" />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {createOpen && canPost ? (
        <LoanDialog onClose={() => onCreateOpenChange(false)} />
      ) : null}
    </WorkspacePage>
  )
}

const KIND_LABELS: Record<LoanStatementRow['kind'], string> = {
  other_income: 'Other income',
  loan_opening: 'Loan taken',
  loan_additional: 'More loan taken',
  loan_repayment: 'Repayment',
  loan_fee: 'Charges',
  journal: 'Journal',
  transfer: 'Transfer',
  adjustment: 'Adjustment',
}

type OpenDialog = LoanEntryMode | 'edit' | 'remove' | null

export function LoanPage({ loanId }: { loanId: string }) {
  const trpc = useTRPC()
  const navigate = useNavigate()
  const refresh = useRefreshCashBank()
  const { companyId, isReady, capabilities } = useWorkspace()
  const canPost = capabilities.includes('post_voucher')
  const loans = useLoans()
  const loan = loans.data?.find((row) => row.id === loanId)
  const statement = useQuery(
    trpc.cashBank.loanStatement.queryOptions(
      companyId && isReady && loan ? { companyId, loanId } : skipToken,
    ),
  )
  const [dialog, setDialog] = React.useState<OpenDialog>(null)
  const [cancelling, setCancelling] = React.useState<LoanStatementRow | null>(
    null,
  )
  const removeLoan = useMutation(trpc.cashBank.removeLoan.mutationOptions())
  const cancelEntry = useMutation(trpc.cashBank.cancelEntry.mutationOptions())
  const close = () => setDialog(null)

  async function remove() {
    if (!companyId || !loan) return
    try {
      await removeLoan.mutateAsync({ companyId, loanId })
      await navigate({ to: '/app/loans' })
      await refresh()
      toast.success(`${loan.name} deleted`)
    } catch (error) {
      toastActionError(error, 'Could not delete the loan')
    }
  }

  async function cancel(row: LoanStatementRow) {
    if (!companyId) return
    try {
      await cancelEntry.mutateAsync({ companyId, id: row.id })
      await refresh()
      toast.success(`${row.entryNumber} cancelled`)
    } catch (error) {
      toastActionError(error, 'Could not cancel the entry')
    }
  }

  const failed = loans.isError ? loans : statement.isError ? statement : null
  const details = loan
    ? [
        loan.lender,
        loan.accountNumber && `A/c ${loan.accountNumber}`,
        loan.interestRate && `${loan.interestRate}% a year`,
        loan.termMonths && `${loan.termMonths} months`,
        loan.description,
      ].filter(Boolean)
    : []

  return (
    <WorkspacePage
      actions={
        canPost && loan ? (
          <>
            <Button onClick={() => setDialog('repay')}>Repay</Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button size="icon" variant="outline">
                  <MoreHorizontalIcon />
                  <span className="sr-only">More actions</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem onSelect={() => setDialog('add')}>
                  Take more loan
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog('charge')}>
                  Add charges
                </DropdownMenuItem>
                <DropdownMenuItem onSelect={() => setDialog('edit')}>
                  Edit loan
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() => setDialog('remove')}
                  variant="destructive"
                >
                  Delete loan
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </>
        ) : null
      }
      description={details.join(' · ') || undefined}
      title={loan?.name ?? 'Loan'}
    >
      <Button asChild className="self-start" size="sm" variant="ghost">
        <Link to="/app/loans">
          <ArrowLeftIcon data-icon="inline-start" />
          Loan accounts
        </Link>
      </Button>
      {loan || !loans.data ? (
        <SummaryStrip
          figures={[
            { label: 'Still to repay', value: loan?.balance },
            { label: 'Principal paid', value: loan?.principalPaid },
            { label: 'Interest paid', value: loan?.interestPaid },
            { label: 'Charges', value: loan?.charges },
          ]}
        />
      ) : null}
      <Card className="gap-0 overflow-hidden py-0">
        <CardContent className="p-0">
          {failed ? (
            <ListError
              message={getFormErrorMessage(
                failed.error,
                'The loan could not be loaded',
              )}
              onRetry={() => void failed.refetch()}
            />
          ) : loans.data && !loan ? (
            <ListEmpty icon={HandCoinsIcon} title="Loan not found">
              <Button asChild variant="outline">
                <Link to="/app/loans">See all loans</Link>
              </Button>
            </ListEmpty>
          ) : !statement.data ? (
            <ListLoading />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="hidden pl-4 sm:table-cell">
                    Date
                  </TableHead>
                  <TableHead className="pl-4 sm:pl-2">Details</TableHead>
                  <TableHead className="hidden text-right md:table-cell">
                    Principal
                  </TableHead>
                  <TableHead className="hidden text-right md:table-cell">
                    Interest
                  </TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Still to repay
                  </TableHead>
                  <TableHead className="w-0 pr-2">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {[...statement.data].reverse().map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="hidden pl-4 sm:table-cell">
                      {formatMediumDate(row.entryDate)}
                    </TableCell>
                    <TableCell className="max-w-44 pl-4 sm:max-w-72 sm:pl-2">
                      <span className="block font-medium">
                        {KIND_LABELS[row.kind]}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">
                        {[row.accountName, row.entryNumber, row.narration]
                          .filter(Boolean)
                          .join(' · ')}
                      </span>
                      <span className="block text-xs text-muted-foreground sm:hidden">
                        {formatMediumDate(row.entryDate)}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-right font-mono tabular-nums md:table-cell">
                      {row.kind === 'loan_repayment'
                        ? formatInr(new Decimal(row.principal).abs().toFixed(2))
                        : ''}
                    </TableCell>
                    <TableCell className="hidden text-right font-mono tabular-nums md:table-cell">
                      {Number(row.interestAmount) > 0
                        ? formatInr(row.interestAmount)
                        : ''}
                    </TableCell>
                    <TableCell className="text-right font-mono tabular-nums">
                      {formatInr(row.amount)}
                      <span className="block text-xs text-muted-foreground sm:hidden">
                        Owed {formatInr(row.balance)}
                      </span>
                    </TableCell>
                    <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                      {formatInr(row.balance)}
                    </TableCell>
                    <TableCell className="pr-2">
                      {canPost &&
                      row.kind !== 'loan_opening' &&
                      row.kind !== 'journal' ? (
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button size="icon-sm" variant="ghost">
                              <MoreHorizontalIcon />
                              <span className="sr-only">
                                Actions for {row.entryNumber}
                              </span>
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem
                              onSelect={() => setCancelling(row)}
                              variant="destructive"
                            >
                              Cancel entry
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {loan && dialog === 'edit' ? (
        <LoanDialog loan={loan} onClose={close} />
      ) : null}
      {loan &&
      (dialog === 'repay' || dialog === 'add' || dialog === 'charge') ? (
        <LoanEntryDialog loan={loan} mode={dialog} onClose={close} />
      ) : null}
      <ConfirmDialog
        confirmLabel="Delete loan"
        description="Every entry on this loan is reversed, including repayments, interest and charges. This cannot be undone."
        onConfirm={() => void remove()}
        onOpenChange={(open) => {
          if (!open) close()
        }}
        open={dialog === 'remove'}
        title={`Delete ${loan?.name ?? 'loan'}?`}
      />
      <ConfirmDialog
        confirmLabel="Cancel entry"
        description="The money and the loan go back to where they were before this entry. This cannot be undone."
        onConfirm={() => cancelling && void cancel(cancelling)}
        onOpenChange={(open) => {
          if (!open) setCancelling(null)
        }}
        open={cancelling !== null}
        title={`Cancel ${cancelling?.entryNumber ?? 'entry'}?`}
      />
    </WorkspacePage>
  )
}
