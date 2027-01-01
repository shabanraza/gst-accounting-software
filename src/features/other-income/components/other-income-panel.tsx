import * as React from 'react'
import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import Decimal from 'decimal.js'
import { MoreHorizontalIcon, PlusIcon, ReceiptIcon } from 'lucide-react'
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
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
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
import { OtherIncomeDialog } from '#/features/other-income/components/other-income-dialog.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { paymentVoucherStatusBadgeIntent } from '#/lib/badge-intent.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { currentFinancialYearStart } from '#/lib/gst-period.ts'
import { cn } from '#/lib/utils.ts'

import type { CashBankEntryRecord } from '#/features/banking/cash-bank-service.ts'

const ALL = 'all'

export function OtherIncomePanel({
  createOpen,
  onCreateOpenChange,
}: {
  createOpen: boolean
  onCreateOpenChange: (open: boolean) => void
}) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId, isReady, capabilities } = useWorkspace()
  const [search, setSearch] = React.useState('')
  const [category, setCategory] = React.useState(ALL)
  const [cancelling, setCancelling] =
    React.useState<CashBankEntryRecord | null>(null)
  const canPost = capabilities.includes('post_voucher')

  const query = useQuery(
    trpc.cashBank.income.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const ledgers =
    useQuery(
      trpc.accounting.listLedgerAccounts.queryOptions(
        companyId && isReady ? { companyId } : skipToken,
      ),
    ).data ?? []
  const cancel = useMutation(trpc.cashBank.cancelEntry.mutationOptions())

  const ledgerName = (id: string) =>
    ledgers.find((row) => row.id === id)?.name ?? ''
  const entries = query.data ?? []
  const words = search.trim().toLowerCase()
  const rows = entries
    .filter(
      (row) =>
        (category === ALL || row.fromAccountId === category) &&
        [
          row.entryNumber,
          row.narration,
          row.amount,
          ledgerName(row.fromAccountId),
        ]
          .join(' ')
          .toLowerCase()
          .includes(words),
    )
    .sort(
      (left, right) =>
        right.entryDate.localeCompare(left.entryDate) ||
        right.createdAt.getTime() - left.createdAt.getTime(),
    )
  const totalSince = (from: string) =>
    query.data &&
    entries
      .filter((row) => row.status !== 'cancelled' && row.entryDate >= from)
      .reduce((sum, row) => sum.plus(row.amount), new Decimal(0))
      .toFixed(2)
  const categories = [...new Set(entries.map((row) => row.fromAccountId))]
    .map((id) => ({ value: id, label: ledgerName(id) }))
    .filter((option) => option.label)
    .sort((left, right) => left.label.localeCompare(right.label))
  const addButton = canPost ? (
    <Button onClick={() => onCreateOpenChange(true)}>
      <PlusIcon data-icon="inline-start" />
      New income
    </Button>
  ) : null

  async function cancelIncome(entry: CashBankEntryRecord) {
    if (!companyId) return
    try {
      await cancel.mutateAsync({ companyId, id: entry.id })
      await refresh()
      toast.success('Income cancelled')
    } catch (error) {
      toastActionError(error, 'Could not cancel the income')
    }
  }

  return (
    <WorkspacePage actions={addButton} title="Other income">
      <SummaryStrip
        figures={[
          {
            label: 'This month',
            value: totalSince(`${localCalendarDate().slice(0, 7)}-01`),
          },
          {
            label: 'This financial year',
            value: totalSince(currentFinancialYearStart()),
          },
        ]}
      />
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchInput
          aria-label="Search income"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search income"
          value={search}
          wrapperClassName="w-full sm:max-w-xs"
        />
        <div className="w-full sm:w-48">
          <OptionSelect
            id="income-category-filter"
            onValueChange={setCategory}
            options={[{ value: ALL, label: 'All categories' }, ...categories]}
            value={category}
          />
        </div>
      </div>
      <Card className="gap-0 overflow-hidden py-0">
        <CardContent className="p-0">
          {query.isError ? (
            <ListError
              message={getFormErrorMessage(
                query.error,
                'Income could not be loaded',
              )}
              onRetry={() => void query.refetch()}
            />
          ) : !query.data ? (
            <ListLoading />
          ) : entries.length === 0 ? (
            <ListEmpty icon={ReceiptIcon} title="No other income yet">
              {addButton}
            </ListEmpty>
          ) : rows.length === 0 ? (
            <NoMatch
              onClear={() => {
                setSearch('')
                setCategory(ALL)
              }}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="hidden pl-4 sm:table-cell">
                    Date
                  </TableHead>
                  <TableHead className="pl-4 sm:pl-2">Category</TableHead>
                  <TableHead className="hidden md:table-cell">Number</TableHead>
                  <TableHead className="hidden md:table-cell">
                    Received in
                  </TableHead>
                  <TableHead className="text-right">Amount</TableHead>
                  <TableHead className="w-0 pr-2">
                    <span className="sr-only">Actions</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {rows.map((row) => {
                  const cancelled = row.status === 'cancelled'
                  const name = ledgerName(row.fromAccountId)
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="hidden pl-4 sm:table-cell">
                        {formatMediumDate(row.entryDate)}
                      </TableCell>
                      <TableCell className="max-w-44 pl-4 sm:max-w-64 sm:pl-2">
                        <span className="flex items-center gap-2 font-medium">
                          <span className="truncate">{name}</span>
                          {cancelled ? (
                            <Badge
                              variant={paymentVoucherStatusBadgeIntent(
                                row.status,
                              )}
                            >
                              Cancelled
                            </Badge>
                          ) : null}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {row.narration}
                        </span>
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          {formatMediumDate(row.entryDate)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden font-mono text-muted-foreground md:table-cell">
                        {row.entryNumber}
                      </TableCell>
                      <TableCell className="hidden max-w-40 truncate md:table-cell">
                        {ledgerName(row.toAccountId)}
                      </TableCell>
                      <TableCell
                        className={cn(
                          'text-right font-mono tabular-nums',
                          cancelled && 'text-muted-foreground line-through',
                        )}
                      >
                        {formatInr(row.amount)}
                      </TableCell>
                      <TableCell className="pr-2">
                        {canPost && !cancelled ? (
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
                                Cancel income
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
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
      {createOpen && canPost ? (
        <OtherIncomeDialog onClose={() => onCreateOpenChange(false)} />
      ) : null}
      <ConfirmDialog
        confirmLabel="Cancel income"
        description={`${formatInr(cancelling?.amount ?? 0)} comes out of ${ledgerName(cancelling?.toAccountId ?? '') || 'the account'} and the income leaves your reports. This cannot be undone.`}
        onConfirm={() => cancelling && void cancelIncome(cancelling)}
        onOpenChange={(open) => {
          if (!open) setCancelling(null)
        }}
        open={cancelling !== null}
        title="Cancel this income?"
      />
    </WorkspacePage>
  )
}
