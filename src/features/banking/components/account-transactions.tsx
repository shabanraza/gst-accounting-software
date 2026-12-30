import * as React from 'react'
import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import { MoreHorizontalIcon, ReceiptTextIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import { Card, CardContent } from '#/components/ui/card.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu.tsx'
import { SearchInput } from '#/components/ui/search-input.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import {
  getFormErrorMessage,
  toastActionError,
} from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  ConfirmDialog,
  OptionSelect,
  useRefreshCashBank,
} from '#/features/banking/components/cash-bank-form.tsx'
import {
  ListEmpty,
  ListError,
  ListLoading,
  NoMatch,
  SummaryStrip,
} from '#/features/banking/components/list-states.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { currentFinancialYearStart } from '#/lib/gst-period.ts'

import type { AccountTransactionRow } from '#/features/banking/account-transactions-service.ts'
import type { Capability } from '#/features/companies/membership-service.ts'

const PAGE_SIZE = 100

type Period = 'month' | 'year' | 'all'

const PERIODS: Array<{ value: Period; label: string }> = [
  { value: 'month', label: 'This month' },
  { value: 'year', label: 'This financial year' },
  { value: 'all', label: 'All time' },
]

function periodStart(period: Period) {
  if (period === 'month') return `${localCalendarDate().slice(0, 7)}-01`
  return period === 'year' ? currentFinancialYearStart() : undefined
}

const UNDO: Partial<
  Record<
    AccountTransactionRow['source']['kind'],
    { action: string; description: string; capability: Capability }
  >
> = {
  entry: {
    action: 'Cancel entry',
    description:
      'The money goes back to where it was before this entry. This cannot be undone.',
    capability: 'post_voucher',
  },
  voucher: {
    action: 'Cancel payment',
    description:
      'The money is taken out of this account and adjusted bills get their balance back. This cannot be undone.',
    capability: 'post_payment',
  },
  expense: {
    action: 'Cancel expense',
    description:
      'The money goes back to this account and the expense leaves your reports. This cannot be undone.',
    capability: 'post_voucher',
  },
  cheque: {
    action: 'Reopen cheque',
    description:
      'The cheque goes back to the open list and its amount leaves this account.',
    capability: 'post_payment',
  },
}

function useUndo() {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId } = useWorkspace()
  const entry = useMutation(trpc.cashBank.cancelEntry.mutationOptions())
  const voucher = useMutation(trpc.payments.cancel.mutationOptions())
  const expense = useMutation(trpc.expenses.cancel.mutationOptions())
  const cheque = useMutation(trpc.payments.reopenCheque.mutationOptions())
  return async (row: AccountTransactionRow) => {
    if (!companyId) return
    const input = { companyId, id: row.source.id }
    try {
      if (row.source.kind === 'entry') await entry.mutateAsync(input)
      if (row.source.kind === 'voucher') await voucher.mutateAsync(input)
      if (row.source.kind === 'expense') await expense.mutateAsync(input)
      if (row.source.kind === 'cheque') await cheque.mutateAsync(input)
      await refresh()
      toast.success(
        row.source.kind === 'cheque'
          ? 'Cheque reopened'
          : `${row.number || row.type} cancelled`,
      )
    } catch (error) {
      toastActionError(error, 'Could not cancel')
    }
  }
}

/** Balance, search and every movement of one cash or bank account. */
export function AccountTransactionsView({
  ledgerAccountId,
  emptyAction,
}: {
  ledgerAccountId: string
  emptyAction?: React.ReactNode
}) {
  const trpc = useTRPC()
  const undo = useUndo()
  const { companyId, isReady, capabilities } = useWorkspace()
  const [period, setPeriod] = React.useState<Period>('year')
  const [search, setSearch] = React.useState('')
  const [limit, setLimit] = React.useState(PAGE_SIZE)
  const [target, setTarget] = React.useState<AccountTransactionRow | null>(null)

  const query = useQuery(
    trpc.cashBank.transactions.queryOptions(
      companyId && isReady
        ? { companyId, ledgerAccountId, from: periodStart(period) }
        : skipToken,
    ),
  )
  const data = query.data
  const words = search.trim().toLowerCase()
  const matches = (data?.rows ?? [])
    .filter((row) =>
      [row.type, row.number, row.details, row.moneyIn, row.moneyOut]
        .join(' ')
        .toLowerCase()
        .includes(words),
    )
    .reverse()
  const hasForward = Number(data?.broughtForward ?? 0) !== 0
  const isEmpty = data && data.rows.length === 0 && !hasForward
  const undoTarget = target ? UNDO[target.source.kind] : undefined

  return (
    <>
      <SummaryStrip
        figures={[
          { label: 'Balance', value: data?.balance },
          { label: 'Money in', value: data?.moneyIn, tone: 'money-in' },
          { label: 'Money out', value: data?.moneyOut, tone: 'money-out' },
        ]}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput
          aria-label="Search transactions"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search transactions"
          value={search}
          wrapperClassName="w-full sm:max-w-xs"
        />
        <div className="w-full sm:w-48">
          <OptionSelect
            id="account-period"
            onValueChange={(value) => setPeriod(value as Period)}
            options={PERIODS}
            value={period}
          />
        </div>
      </div>
      <Card className="gap-0 overflow-hidden py-0">
        <CardContent className="p-0">
          {query.isError ? (
            <ListError
              message={getFormErrorMessage(
                query.error,
                'Transactions could not be loaded',
              )}
              onRetry={() => void query.refetch()}
            />
          ) : !data ? (
            <ListLoading />
          ) : isEmpty ? (
            <ListEmpty
              icon={ReceiptTextIcon}
              title={
                period === 'all'
                  ? 'No transactions yet'
                  : 'No transactions in this period'
              }
            >
              {period === 'all' ? (
                emptyAction
              ) : (
                <Button
                  onClick={() => setPeriod('all')}
                  size="sm"
                  variant="outline"
                >
                  Show all time
                </Button>
              )}
            </ListEmpty>
          ) : words && matches.length === 0 ? (
            <NoMatch onClear={() => setSearch('')} />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="hidden pl-4 sm:table-cell">
                    Date
                  </TableHead>
                  <TableHead className="pl-4 sm:pl-2">Details</TableHead>
                  <TableHead className="hidden md:table-cell">Number</TableHead>
                  <TableHead className="text-right">
                    <span className="sm:hidden">Amount</span>
                    <span className="hidden sm:inline">Money in</span>
                  </TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Money out
                  </TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    Balance
                  </TableHead>
                  <TableHead className="w-0 pr-2">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {matches.slice(0, limit).map((row) => {
                  const canUndo = UNDO[row.source.kind]
                  const isIn = Number(row.moneyIn) > 0
                  return (
                    <TableRow key={row.ledgerEntryId}>
                      <TableCell className="hidden pl-4 sm:table-cell">
                        {formatMediumDate(row.date)}
                      </TableCell>
                      <TableCell className="max-w-44 pl-4 sm:max-w-72 sm:pl-2">
                        <span className="block font-medium">{row.type}</span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {row.details}
                        </span>
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          {formatMediumDate(row.date)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden font-mono text-muted-foreground md:table-cell">
                        {row.number || '—'}
                      </TableCell>
                      <TableCell className="text-right font-mono tabular-nums">
                        <span className="hidden text-money-in sm:inline">
                          {isIn ? formatInr(row.moneyIn) : ''}
                        </span>
                        <span className="sm:hidden">
                          <span
                            className={
                              isIn ? 'text-money-in' : 'text-money-out'
                            }
                          >
                            {isIn ? '+' : '−'}
                            {formatInr(isIn ? row.moneyIn : row.moneyOut)}
                          </span>
                          <span className="block text-xs text-muted-foreground">
                            {formatInr(row.balance)}
                          </span>
                        </span>
                      </TableCell>
                      <TableCell className="hidden text-right font-mono text-money-out tabular-nums sm:table-cell">
                        {isIn ? '' : formatInr(row.moneyOut)}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                        {formatInr(row.balance)}
                      </TableCell>
                      <TableCell className="pr-2">
                        {canUndo &&
                        capabilities.includes(canUndo.capability) ? (
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button size="icon-sm" variant="ghost">
                                <MoreHorizontalIcon />
                                <span className="sr-only">
                                  Actions for {row.number || row.type}
                                </span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onSelect={() => setTarget(row)}
                                variant={
                                  row.source.kind === 'cheque'
                                    ? 'default'
                                    : 'destructive'
                                }
                              >
                                {canUndo.action}
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  )
                })}
                {hasForward && !words && matches.length <= limit ? (
                  <TableRow>
                    <TableCell className="hidden pl-4 sm:table-cell" />
                    <TableCell className="pl-4 text-muted-foreground sm:pl-2">
                      Balance brought forward
                    </TableCell>
                    <TableCell className="hidden md:table-cell" />
                    <TableCell className="text-right font-mono tabular-nums">
                      <span className="sm:hidden">
                        {formatInr(data.broughtForward)}
                      </span>
                    </TableCell>
                    <TableCell className="hidden sm:table-cell" />
                    <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                      {formatInr(data.broughtForward)}
                    </TableCell>
                    <TableCell />
                  </TableRow>
                ) : null}
              </TableBody>
            </Table>
          )}
          {matches.length > limit ? (
            <div className="flex justify-center border-t p-3">
              <Button
                onClick={() => setLimit((current) => current + PAGE_SIZE)}
                size="sm"
                variant="outline"
              >
                Show more
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>
      <ConfirmDialog
        confirmLabel={undoTarget?.action ?? ''}
        description={undoTarget?.description ?? ''}
        onConfirm={() => target && void undo(target)}
        onOpenChange={(open) => {
          if (!open) setTarget(null)
        }}
        open={target !== null}
        title={`${undoTarget?.action ?? ''} ${target?.number ?? ''}?`}
      />
    </>
  )
}
