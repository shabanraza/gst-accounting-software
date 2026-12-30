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
import { ExpenseDialog } from '#/features/expenses/components/expense-dialog.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { paymentVoucherStatusBadgeIntent } from '#/lib/badge-intent.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { currentFinancialYearStart } from '#/lib/gst-period.ts'
import { cn } from '#/lib/utils.ts'

import type { ExpenseRecord } from '#/features/expenses/expense-service.ts'

const ALL = 'all'

export function ExpensesPanel({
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
  const [cancelling, setCancelling] = React.useState<ExpenseRecord | null>(null)
  const canPost = capabilities.includes('post_voucher')

  const query = useQuery(
    trpc.expenses.list.queryOptions(
      companyId && isReady ? { companyId, includeCancelled: true } : skipToken,
    ),
  )
  const ledgers =
    useQuery(
      trpc.accounting.listLedgerAccounts.queryOptions(
        companyId && isReady ? { companyId } : skipToken,
      ),
    ).data ?? []
  const cancel = useMutation(trpc.expenses.cancel.mutationOptions())

  const ledgerName = (id: string) => {
    const ledger = ledgers.find((row) => row.id === id)
    return ledger?.systemKey === 'expenses' ? 'General' : (ledger?.name ?? '')
  }
  const expenses = query.data ?? []
  const words = search.trim().toLowerCase()
  const rows = expenses
    .filter(
      (row) =>
        (category === ALL || row.expenseAccountId === category) &&
        [
          row.expenseNumber,
          row.narration,
          row.supplierName,
          row.amount,
          ledgerName(row.expenseAccountId),
          ...row.items.map((item) => item.name),
        ]
          .join(' ')
          .toLowerCase()
          .includes(words),
    )
    .sort(
      (left, right) =>
        right.expenseDate.localeCompare(left.expenseDate) ||
        right.createdAt.getTime() - left.createdAt.getTime(),
    )
  const totalSince = (from: string) =>
    query.data &&
    expenses
      .filter((row) => row.status !== 'cancelled' && row.expenseDate >= from)
      .reduce((sum, row) => sum.plus(row.amount), new Decimal(0))
      .toFixed(2)
  const categories = [...new Set(expenses.map((row) => row.expenseAccountId))]
    .map((id) => ({ value: id, label: ledgerName(id) }))
    .filter((option) => option.label)
    .sort((left, right) => left.label.localeCompare(right.label))
  const addButton = canPost ? (
    <Button onClick={() => onCreateOpenChange(true)}>
      <PlusIcon data-icon="inline-start" />
      New expense
    </Button>
  ) : null

  async function cancelExpense(expense: ExpenseRecord) {
    if (!companyId) return
    try {
      await cancel.mutateAsync({ companyId, id: expense.id })
      await refresh()
      toast.success('Expense cancelled')
    } catch (error) {
      toastActionError(error, 'Could not cancel the expense')
    }
  }

  return (
    <WorkspacePage actions={addButton} title="Expenses">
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
          aria-label="Search expenses"
          onChange={(event) => setSearch(event.target.value)}
          placeholder="Search expenses"
          value={search}
          wrapperClassName="w-full sm:max-w-xs"
        />
        <div className="w-full sm:w-48">
          <OptionSelect
            id="expense-category-filter"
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
                'Expenses could not be loaded',
              )}
              onRetry={() => void query.refetch()}
            />
          ) : !query.data ? (
            <ListLoading />
          ) : expenses.length === 0 ? (
            <ListEmpty icon={ReceiptIcon} title="No expenses yet">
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
                    Paid from
                  </TableHead>
                  <TableHead className="hidden text-right sm:table-cell">
                    GST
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
                  const name = ledgerName(row.expenseAccountId)
                  const details = [
                    row.narration === name ? '' : row.narration,
                    row.items.map((item) => item.name).join(', '),
                    row.supplierName,
                  ]
                    .filter(Boolean)
                    .join(' · ')
                  return (
                    <TableRow key={row.id}>
                      <TableCell className="hidden pl-4 sm:table-cell">
                        {formatMediumDate(row.expenseDate)}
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
                          {details}
                        </span>
                        <span className="block text-xs text-muted-foreground sm:hidden">
                          {formatMediumDate(row.expenseDate)}
                        </span>
                      </TableCell>
                      <TableCell className="hidden font-mono text-muted-foreground md:table-cell">
                        {row.expenseNumber || '—'}
                      </TableCell>
                      <TableCell className="hidden max-w-40 truncate md:table-cell">
                        {ledgerName(row.paymentAccountId)}
                      </TableCell>
                      <TableCell className="hidden text-right font-mono tabular-nums sm:table-cell">
                        {Number(row.gstAmount) > 0
                          ? formatInr(row.gstAmount)
                          : '—'}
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
                                  Actions for {row.expenseNumber || name}
                                </span>
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem
                                onSelect={() => setCancelling(row)}
                                variant="destructive"
                              >
                                Cancel expense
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
        <ExpenseDialog onClose={() => onCreateOpenChange(false)} />
      ) : null}
      <ConfirmDialog
        confirmLabel="Cancel expense"
        description={`${formatInr(cancelling?.amount ?? 0)} goes back to ${ledgerName(cancelling?.paymentAccountId ?? '') || 'the account'} and the expense leaves your reports. This cannot be undone.`}
        onConfirm={() => cancelling && void cancelExpense(cancelling)}
        onOpenChange={(open) => {
          if (!open) setCancelling(null)
        }}
        open={cancelling !== null}
        title="Cancel this expense?"
      />
    </WorkspacePage>
  )
}
