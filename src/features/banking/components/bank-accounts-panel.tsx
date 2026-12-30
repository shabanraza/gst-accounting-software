import * as React from 'react'
import { useMutation } from '@tanstack/react-query'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  ArrowLeftIcon,
  ArrowLeftRightIcon,
  ChevronRightIcon,
  LandmarkIcon,
  MoreHorizontalIcon,
  PlusIcon,
} from 'lucide-react'
import Decimal from 'decimal.js'
import { toast } from 'sonner'

import { Badge } from '#/components/ui/badge.tsx'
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
import { AccountTransactionsView } from '#/features/banking/components/account-transactions.tsx'
import {
  AdjustBalanceDialog,
  BankAccountDialog,
  TransferDialog,
} from '#/features/banking/components/cash-bank-dialogs.tsx'
import {
  ConfirmDialog,
  useCashBankAccounts,
  useRefreshCashBank,
} from '#/features/banking/components/cash-bank-form.tsx'
import {
  ListEmpty,
  ListError,
  ListLoading,
  SummaryStrip,
} from '#/features/banking/components/list-states.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

function maskedNumber(value: string) {
  return value.length > 4 ? `•••• ${value.slice(-4)}` : value
}

export function BankAccountsPanel({
  createOpen,
  onCreateOpenChange,
}: {
  createOpen: boolean
  onCreateOpenChange: (open: boolean) => void
}) {
  const navigate = useNavigate()
  const { capabilities } = useWorkspace()
  const query = useCashBankAccounts()
  const [transferOpen, setTransferOpen] = React.useState(false)
  const canPost = capabilities.includes('post_voucher')
  const accounts = query.data ?? []
  const banks = accounts.filter((row) => row.type === 'bank')
  const total = (rows: typeof accounts) =>
    query.data &&
    rows.reduce((sum, row) => sum.plus(row.balance), new Decimal(0)).toFixed(2)
  // Only the untouched built-in ledger: nothing worth listing yet.
  const isEmpty =
    banks.length === 0 ||
    (banks.length === 1 &&
      banks[0].isBuiltIn &&
      !banks[0].openingDate &&
      Number(banks[0].balance) === 0)
  const addButton = canPost ? (
    <Button onClick={() => onCreateOpenChange(true)}>
      <PlusIcon data-icon="inline-start" />
      Add bank account
    </Button>
  ) : null

  return (
    <WorkspacePage
      actions={
        canPost ? (
          <>
            <Button onClick={() => setTransferOpen(true)} variant="outline">
              <ArrowLeftRightIcon data-icon="inline-start" />
              Transfer
            </Button>
            {addButton}
          </>
        ) : null
      }
      title="Bank accounts"
    >
      <SummaryStrip
        figures={[
          { label: 'In bank', value: total(banks) },
          {
            label: 'Cash in hand',
            value: total(accounts.filter((row) => row.type === 'cash')),
          },
          { label: 'Total', value: total(accounts) },
        ]}
      />
      <Card className="gap-0 overflow-hidden py-0">
        <CardContent className="p-0">
          {query.isError ? (
            <ListError
              message={getFormErrorMessage(
                query.error,
                'Bank accounts could not be loaded',
              )}
              onRetry={() => void query.refetch()}
            />
          ) : !query.data ? (
            <ListLoading rows={3} />
          ) : isEmpty ? (
            <ListEmpty icon={LandmarkIcon} title="No bank accounts yet">
              {addButton}
            </ListEmpty>
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="pl-4">Account</TableHead>
                  <TableHead className="hidden sm:table-cell">
                    Account number
                  </TableHead>
                  <TableHead className="hidden md:table-cell">IFSC</TableHead>
                  <TableHead className="hidden lg:table-cell">UPI ID</TableHead>
                  <TableHead className="text-right">Balance</TableHead>
                  <TableHead className="w-0 pr-4">
                    <span className="sr-only">Open</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {banks.map((row) => (
                  <TableRow
                    className="cursor-pointer"
                    key={row.ledgerAccountId}
                    onClick={() =>
                      void navigate({
                        to: '/app/bank-accounts/$accountId',
                        params: { accountId: row.ledgerAccountId },
                      })
                    }
                  >
                    <TableCell className="max-w-48 pl-4">
                      <span className="flex items-center gap-2">
                        <Link
                          className="truncate font-medium underline-offset-4 hover:underline"
                          onClick={(event) => event.stopPropagation()}
                          params={{ accountId: row.ledgerAccountId }}
                          to="/app/bank-accounts/$accountId"
                        >
                          {row.name}
                        </Link>
                        {row.printOnInvoice ? (
                          <Badge
                            className="hidden sm:inline-flex"
                            variant="neutral"
                          >
                            On invoices
                          </Badge>
                        ) : null}
                      </span>
                      {row.accountNumber ? (
                        <span className="block font-mono text-xs text-muted-foreground sm:hidden">
                          {maskedNumber(row.accountNumber)}
                        </span>
                      ) : null}
                    </TableCell>
                    <TableCell className="hidden font-mono sm:table-cell">
                      {maskedNumber(row.accountNumber) || '—'}
                    </TableCell>
                    <TableCell className="hidden font-mono md:table-cell">
                      {row.ifsc || '—'}
                    </TableCell>
                    <TableCell className="hidden max-w-48 truncate lg:table-cell">
                      {row.upiId || '—'}
                    </TableCell>
                    <TableCell
                      className={cn(
                        'text-right font-mono font-medium tabular-nums',
                        Number(row.balance) < 0 && 'text-destructive',
                      )}
                    >
                      {formatInr(row.balance)}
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
        <BankAccountDialog onClose={() => onCreateOpenChange(false)} />
      ) : null}
      {transferOpen ? (
        <TransferDialog onClose={() => setTransferOpen(false)} />
      ) : null}
    </WorkspacePage>
  )
}

type OpenDialog = 'transfer' | 'adjust' | 'edit' | 'remove' | null

/** One bank account, or cash when `accountId` is left out. */
export function CashBankAccountPage({ accountId }: { accountId?: string }) {
  const trpc = useTRPC()
  const navigate = useNavigate()
  const refresh = useRefreshCashBank()
  const { companyId, capabilities } = useWorkspace()
  const query = useCashBankAccounts()
  const [dialog, setDialog] = React.useState<OpenDialog>(null)
  const remove = useMutation(trpc.cashBank.removeBankAccount.mutationOptions())
  const account = query.data?.find((row) =>
    accountId ? row.ledgerAccountId === accountId : row.type === 'cash',
  )
  const isCash = !accountId || account?.type === 'cash'
  const canPost = capabilities.includes('post_voucher')
  const close = () => setDialog(null)

  async function removeAccount() {
    if (!companyId || !account) return
    try {
      await remove.mutateAsync({
        companyId,
        ledgerAccountId: account.ledgerAccountId,
      })
      await navigate({ to: '/app/bank-accounts' })
      await refresh()
      toast.success(`${account.name} removed`)
    } catch (error) {
      toastActionError(error, 'Could not remove the bank account')
    }
  }

  const details = account
    ? [
        account.accountNumber && `A/c ${account.accountNumber}`,
        account.ifsc && `IFSC ${account.ifsc}`,
        account.upiId,
      ].filter(Boolean)
    : []

  return (
    <WorkspacePage
      actions={
        canPost && account ? (
          <>
            <Button onClick={() => setDialog('transfer')} variant="outline">
              <ArrowLeftRightIcon data-icon="inline-start" />
              Transfer
            </Button>
            <Button onClick={() => setDialog('adjust')}>
              {isCash ? 'Adjust cash' : 'Adjust balance'}
            </Button>
            {isCash ? null : (
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button size="icon" variant="outline">
                    <MoreHorizontalIcon />
                    <span className="sr-only">More actions</span>
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => setDialog('edit')}>
                    Edit account
                  </DropdownMenuItem>
                  {account.isBuiltIn ? null : (
                    <DropdownMenuItem
                      onSelect={() => setDialog('remove')}
                      variant="destructive"
                    >
                      Remove account
                    </DropdownMenuItem>
                  )}
                </DropdownMenuContent>
              </DropdownMenu>
            )}
          </>
        ) : null
      }
      description={details.join(' · ') || undefined}
      title={isCash ? 'Cash in hand' : (account?.name ?? 'Bank account')}
    >
      {accountId ? (
        <Button asChild className="self-start" size="sm" variant="ghost">
          <Link to="/app/bank-accounts">
            <ArrowLeftIcon data-icon="inline-start" />
            Bank accounts
          </Link>
        </Button>
      ) : null}
      {query.isError ? (
        <Card>
          <ListError
            message={getFormErrorMessage(
              query.error,
              'The account could not be loaded',
            )}
            onRetry={() => void query.refetch()}
          />
        </Card>
      ) : !query.data ? (
        <Card>
          <ListLoading />
        </Card>
      ) : !account ? (
        <Card>
          <ListEmpty icon={LandmarkIcon} title="Bank account not found">
            <Button asChild variant="outline">
              <Link to="/app/bank-accounts">See all bank accounts</Link>
            </Button>
          </ListEmpty>
        </Card>
      ) : (
        <AccountTransactionsView
          emptyAction={
            canPost ? (
              <Button onClick={() => setDialog('adjust')} variant="outline">
                {isCash ? 'Add cash' : 'Add money'}
              </Button>
            ) : null
          }
          key={account.ledgerAccountId}
          ledgerAccountId={account.ledgerAccountId}
        />
      )}
      {account && dialog === 'transfer' ? (
        <TransferDialog
          fromAccountId={account.ledgerAccountId}
          onClose={close}
        />
      ) : null}
      {account && dialog === 'adjust' ? (
        <AdjustBalanceDialog account={account} onClose={close} />
      ) : null}
      {account && dialog === 'edit' ? (
        <BankAccountDialog account={account} onClose={close} />
      ) : null}
      <ConfirmDialog
        confirmLabel="Remove account"
        description="It leaves your lists and its opening balance is reversed. An account with other money in it has to be emptied first."
        onConfirm={() => void removeAccount()}
        onOpenChange={(open) => {
          if (!open) close()
        }}
        open={dialog === 'remove'}
        title={`Remove ${account?.name ?? 'account'}?`}
      />
    </WorkspacePage>
  )
}
