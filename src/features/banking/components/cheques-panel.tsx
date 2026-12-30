import * as React from 'react'
import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import Decimal from 'decimal.js'
import { MoreHorizontalIcon, TicketCheckIcon } from 'lucide-react'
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
import { SearchInput } from '#/components/ui/search-input.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import {
  getFormErrorMessage,
  toastActionError,
} from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { ClearChequeDialog } from '#/features/banking/components/cash-bank-dialogs.tsx'
import {
  ConfirmDialog,
  useCashBankAccounts,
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
import { chequeBadgeIntent } from '#/lib/badge-intent.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { PaymentVoucherRecord } from '#/features/payments/payment-voucher-service.ts'

type Filter = 'open' | 'cleared' | 'all'

function statusLabel(voucher: PaymentVoucherRecord) {
  if (voucher.cheque?.status !== 'cleared') return 'Open'
  return voucher.kind === 'receipt' ? 'Deposited' : 'Cleared'
}

/** Cheques received and given, until each one reaches the bank. */
export function ChequesPanel() {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId, isReady, capabilities } = useWorkspace()
  const [filter, setFilter] = React.useState<Filter>('open')
  const [search, setSearch] = React.useState('')
  const [clearing, setClearing] = React.useState<PaymentVoucherRecord | null>(
    null,
  )
  const [undoing, setUndoing] = React.useState<PaymentVoucherRecord | null>(
    null,
  )
  const input = companyId && isReady ? { companyId } : skipToken
  const query = useQuery(trpc.payments.list.queryOptions(input))
  const parties = useQuery(trpc.parties.list.queryOptions(input)).data ?? []
  const accounts = useCashBankAccounts().data ?? []
  const reopen = useMutation(trpc.payments.reopenCheque.mutationOptions())
  const cancel = useMutation(trpc.payments.cancel.mutationOptions())
  const canPost = capabilities.includes('post_payment')

  const partyName = (id: string) =>
    parties.find((row) => row.id === id)?.name ?? ''
  const cheques = (query.data ?? []).filter(
    (row) => row.cheque && row.status === 'posted',
  )
  const words = search.trim().toLowerCase()
  const rows = cheques.filter(
    (row) =>
      (filter === 'all' || row.cheque?.status === filter) &&
      [row.voucherNumber, row.reference, partyName(row.partyId), row.amount]
        .join(' ')
        .toLowerCase()
        .includes(words),
  )
  const openTotal = (kind: 'receipt' | 'payment') =>
    query.data &&
    cheques
      .filter((row) => row.kind === kind && row.cheque?.status === 'open')
      .reduce((sum, row) => sum.plus(row.amount), new Decimal(0))
      .toFixed(2)

  async function undo(voucher: PaymentVoucherRecord) {
    if (!companyId) return
    const wasCleared = voucher.cheque?.status === 'cleared'
    try {
      await (wasCleared ? reopen : cancel).mutateAsync({
        companyId,
        id: voucher.id,
      })
      await refresh()
      toast.success(
        wasCleared ? 'Cheque reopened' : `${voucher.voucherNumber} cancelled`,
      )
    } catch (error) {
      toastActionError(error, 'Could not update the cheque')
    }
  }
  const undoingCleared = undoing?.cheque?.status === 'cleared'

  return (
    <WorkspacePage title="Cheques">
      <SummaryStrip
        figures={[
          {
            label: 'To deposit',
            value: openTotal('receipt'),
            tone: 'money-in',
          },
          {
            label: 'Given, not cleared',
            value: openTotal('payment'),
            tone: 'money-out',
          },
        ]}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <Tabs
          onValueChange={(value) => setFilter(value as Filter)}
          value={filter}
        >
          <TabsList>
            <TabsTrigger value="open">Open</TabsTrigger>
            <TabsTrigger value="cleared">Cleared</TabsTrigger>
            <TabsTrigger value="all">All</TabsTrigger>
          </TabsList>
        </Tabs>
        <SearchInput
          aria-label="Search cheques"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search party or cheque number"
          value={search}
          wrapperClassName="w-full sm:max-w-xs"
        />
      </div>
      <Card className="gap-0 overflow-hidden py-0">
        <CardContent className="p-0">
          {query.isError ? (
            <ListError
              message={getFormErrorMessage(
                query.error,
                'Cheques could not be loaded',
              )}
              onRetry={() => void query.refetch()}
            />
          ) : !query.data ? (
            <ListLoading />
          ) : cheques.length === 0 ? (
            <ListEmpty icon={TicketCheckIcon} title="No cheques yet" />
          ) : rows.length === 0 ? (
            words ? (
              <NoMatch
                onClear={() => {
                  setSearch('')
                  setFilter('all')
                }}
              />
            ) : (
              <ListEmpty
                icon={TicketCheckIcon}
                title={
                  filter === 'open' ? 'No open cheques' : 'No cleared cheques'
                }
              >
                <Button
                  onClick={() => setFilter('all')}
                  size="sm"
                  variant="outline"
                >
                  Show all cheques
                </Button>
              </ListEmpty>
            )
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="hidden pl-4 sm:table-cell">
                    Date
                  </TableHead>
                  <TableHead className="pl-4 sm:pl-2">Party</TableHead>
                  <TableHead className="hidden md:table-cell">
                    Cheque no.
                  </TableHead>
                  <TableHead className="hidden sm:table-cell">Status</TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="w-0 pr-2">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const received = row.kind === 'receipt'
                  const cleared = row.cheque?.status === 'cleared'
                  const bank = accounts.find(
                    (entry) => entry.ledgerAccountId === row.cheque?.accountId,
                  )
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="hidden pl-4 sm:table-cell">
                        {formatMediumDate(row.voucherDate)}
                      </TableCell>
                      <TableCell className="max-w-32 pl-4 sm:max-w-56 sm:pl-2">
                        <span className="block truncate font-medium">
                          {partyName(row.partyId)}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {received ? 'Received' : 'Given'} ·{' '}
                          <span className="font-mono">{row.voucherNumber}</span>
                        </span>
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          {statusLabel(row)} ·{' '}
                          {formatMediumDate(row.voucherDate)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden font-mono md:table-cell">
                        {row.reference || '—'}
                      </TableCell>
                      <TableCell className="hidden sm:table-cell">
                        <Badge variant={chequeBadgeIntent(row.cheque?.status)}>
                          {statusLabel(row)}
                        </Badge>
                        {cleared && row.cheque?.clearedDate ? (
                          <span className="mt-0.5 block text-xs text-muted-foreground">
                            {[
                              bank?.name,
                              formatMediumDate(row.cheque.clearedDate),
                            ]
                              .filter(Boolean)
                              .join(' · ')}
                          </span>
                        ) : null}
                      </TableCell>
                      <TableCell
                        className={`text-right font-mono tabular-nums ${received ? 'text-money-in' : 'text-money-out'}`}
                      >
                        {formatInr(row.amount)}
                      </TableCell>
                      <TableCell className="pr-2">
                        {canPost ? (
                          <div className="flex justify-end gap-1">
                            {cleared ? null : (
                              <Button
                                onClick={() => setClearing(row)}
                                size="sm"
                                variant="outline"
                              >
                                {received ? 'Deposit' : 'Clear'}
                              </Button>
                            )}
                            <DropdownMenu>
                              <DropdownMenuTrigger asChild>
                                <Button size="icon-sm" variant="ghost">
                                  <MoreHorizontalIcon />
                                  <span className="sr-only">
                                    Actions for {row.voucherNumber}
                                  </span>
                                </Button>
                              </DropdownMenuTrigger>
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onSelect={() => setUndoing(row)}
                                  variant={cleared ? 'default' : 'destructive'}
                                >
                                  {cleared
                                    ? 'Reopen cheque'
                                    : 'Bounced or returned'}
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </div>
                        ) : null}
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      {clearing ? (
        <ClearChequeDialog
          cheque={clearing}
          onClose={() => setClearing(null)}
        />
      ) : null}
      <ConfirmDialog
        confirmLabel={undoingCleared ? 'Reopen cheque' : 'Cancel cheque'}
        description={
          undoingCleared
            ? 'The amount leaves the bank account and the cheque is open again.'
            : `${undoing?.voucherNumber ?? 'The entry'} is cancelled and its bills are due again. This cannot be undone.`
        }
        onConfirm={() => undoing && void undo(undoing)}
        onOpenChange={(open) => {
          if (!open) setUndoing(null)
        }}
        open={undoing !== null}
        title={undoingCleared ? 'Reopen this cheque?' : 'Cancel this cheque?'}
      />
    </WorkspacePage>
  )
}
