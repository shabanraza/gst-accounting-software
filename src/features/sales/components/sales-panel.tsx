import { Link } from '@tanstack/react-router'
import { skipToken, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { PlusIcon, ReceiptIndianRupeeIcon } from 'lucide-react'

import { DataList } from '#/components/list-page/data-list.tsx'
import type { ListColumn } from '#/components/list-page/data-list.tsx'
import { ListToolbar } from '#/components/list-page/list-toolbar.tsx'
import { PeriodFilter } from '#/components/list-page/period-filter.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import { ActiveFilterChip } from '#/features/app-shell/components/active-filter-chip.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { DraftsButton } from '#/features/drafts/components/drafts-button.tsx'
import { resolveListFilter } from '#/features/app-shell/list-filter.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useVoucherListState } from '#/features/documents/components/use-voucher-list-state.ts'
import type { VoucherTab } from '#/features/documents/components/use-voucher-list-state.ts'
import { VoucherPreviewSheet } from '#/features/documents/components/voucher-preview-sheet.tsx'
import {
  nextVoucherListCursor,
  VOUCHER_LIST_PAGE_SIZE,
} from '#/features/documents/voucher-list-pagination.ts'
import { useInvoiceActions } from '#/features/sales/components/use-invoice-actions.tsx'
import type { SalesInvoiceRecord } from '#/features/sales/sales-invoice-service.ts'
import {
  eWayBillStatusBadgeIntent,
  invoiceStatusBadgeIntent,
} from '#/lib/badge-intent.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

const tabs: Array<{ value: VoucherTab; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'Pending', label: 'Unpaid' },
  { value: 'Part paid', label: 'Part paid' },
  { value: 'overdue', label: 'Overdue' },
  { value: 'Paid', label: 'Paid' },
]

export function SalesPanel({
  partyId,
  onClearPartyFilter,
  viewId,
  onViewChange,
}: {
  partyId?: string
  onClearPartyFilter: () => void
  viewId?: string
  onViewChange: (id: string | undefined) => void
}) {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const actions = useInvoiceActions()

  const partiesQuery = useQuery(
    trpc.parties.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const parties = partiesQuery.data ?? []
  const partyFilter = resolveListFilter(
    partyId,
    parties.map((party) => ({ id: party.id, label: party.name })),
    partiesQuery.isSuccess,
  )
  const list = useVoucherListState(partyFilter.id)
  const salesQuery = useInfiniteQuery(
    trpc.sales.list.infiniteQueryOptions(
      companyId && isReady
        ? { companyId, limit: VOUCHER_LIST_PAGE_SIZE, ...list.filter }
        : skipToken,
      {
        getNextPageParam: (lastPage) =>
          nextVoucherListCursor(
            lastPage,
            VOUCHER_LIST_PAGE_SIZE,
            (row) => row.invoiceDate,
          ),
      },
    ),
  )
  const summaryQuery = useQuery(
    trpc.sales.summary.queryOptions(
      companyId && isReady
        ? { companyId, asOf: list.today, ...list.scope }
        : skipToken,
      { placeholderData: (previous) => previous },
    ),
  )
  const rows = salesQuery.data?.pages.flat() ?? []
  const invoiceIds = rows.slice(0, 500).map((row) => row.id)
  const eWayBillStatuses =
    useQuery(
      trpc.eWayBills.invoiceStatuses.queryOptions(
        companyId && isReady && invoiceIds.length > 0
          ? { companyId, invoiceIds }
          : skipToken,
      ),
    ).data ?? {}

  const partyName = (row: SalesInvoiceRecord) =>
    parties.find((party) => party.id === row.customerId)?.name ??
    row.partyNameSnapshot
  const isOverdue = (row: SalesInvoiceRecord) =>
    row.status !== 'cancelled' &&
    Number(row.outstandingAmount) > 0 &&
    row.dueDate < list.today

  function status(row: SalesInvoiceRecord) {
    const cancelled = row.status === 'cancelled'
    const eWayBill = eWayBillStatuses[row.id]
    return (
      <>
        <Badge
          variant={
            isOverdue(row)
              ? 'destructive'
              : cancelled
                ? 'neutral'
                : invoiceStatusBadgeIntent({ paymentStatus: row.paymentStatus })
          }
        >
          {cancelled
            ? 'Cancelled'
            : isOverdue(row)
              ? 'Overdue'
              : row.paymentStatus === 'Pending'
                ? 'Unpaid'
                : row.paymentStatus}
        </Badge>
        {eWayBill ? (
          <Badge variant={eWayBillStatusBadgeIntent(eWayBill)}>
            {eWayBill === 'due' ? 'E-way bill due' : 'E-way bill'}
          </Badge>
        ) : null}
      </>
    )
  }

  const balance = (row: SalesInvoiceRecord) =>
    row.status === 'cancelled' || Number(row.outstandingAmount) === 0
      ? '–'
      : formatInr(row.outstandingAmount)

  const columns: Array<ListColumn<SalesInvoiceRecord>> = [
    { id: 'number', header: 'Invoice no.', cell: (row) => row.invoiceNumber },
    {
      id: 'date',
      header: 'Date',
      cell: (row) => formatMediumDate(row.invoiceDate),
    },
    {
      id: 'party',
      header: 'Customer',
      className: 'max-w-0 w-1/3 truncate',
      cell: partyName,
    },
    {
      id: 'due',
      header: 'Due date',
      hideBelow: 'xl',
      cell: (row) =>
        row.paymentMode === 'cash' ? '–' : formatMediumDate(row.dueDate),
    },
    {
      id: 'status',
      header: 'Status',
      cell: (row) => <span className="flex gap-1">{status(row)}</span>,
    },
    {
      id: 'total',
      header: 'Amount',
      align: 'right',
      className: 'font-medium',
      cell: (row) => formatInr(row.totalAmount),
    },
    { id: 'balance', header: 'Balance', align: 'right', cell: balance },
  ]

  const summary = summaryQuery.data
  const money = (value: string | undefined) => formatInr(value ?? 0)
  const newSale = (
    <Button asChild size="lg">
      <Link to="/app/sales/new">
        <PlusIcon data-icon="inline-start" />
        New sale
      </Link>
    </Button>
  )

  return (
    <WorkspacePage
      actions={
        <div className="flex flex-wrap gap-2">
          <DraftsButton kind="sales" />
          {newSale}
        </div>
      }
      title="Sales"
    >
      {summaryQuery.isError ? null : (
        <SummaryStrip
          figures={[
            { label: 'Total sale', value: money(summary?.totalAmount) },
            {
              label: 'Received',
              value: money(summary?.settledAmount),
              tone: 'money-in',
            },
            ...(Number(summary?.returnedAmount ?? 0) > 0
              ? [{ label: 'Returned', value: money(summary?.returnedAmount) }]
              : []),
            { label: 'To collect', value: money(summary?.outstandingAmount) },
            {
              label: 'Overdue',
              value: money(summary?.overdueAmount),
              tone:
                Number(summary?.overdueAmount ?? 0) > 0 ? 'alert' : 'default',
              selected: list.tab === 'overdue',
              onSelect: () =>
                list.setTab(list.tab === 'overdue' ? 'all' : 'overdue'),
            },
            { label: 'Due today', value: money(summary?.dueTodayAmount) },
            {
              label: 'Due in 30 days',
              value: money(summary?.dueSoonAmount),
            },
          ]}
          loading={!summary}
        />
      )}
      <ListToolbar
        onSearchChange={list.setSearch}
        onTabChange={list.setTab}
        search={list.search}
        searchPlaceholder="Search invoice no. or customer"
        tab={list.tab}
        tabs={tabs}
      >
        <PeriodFilter onChange={list.setPeriod} value={list.period} />
        {partyFilter.id ? (
          <ActiveFilterChip
            label={partyFilter.label ?? '…'}
            onClear={onClearPartyFilter}
          />
        ) : null}
      </ListToolbar>
      <DataList
        actions={(row) => actions.menu(row)}
        card={(row) => ({
          title: partyName(row),
          subtitle: `${row.invoiceNumber} · ${formatMediumDate(row.invoiceDate)}`,
          amount: formatInr(row.totalAmount),
          amountNote:
            row.status !== 'cancelled' &&
            Number(row.outstandingAmount) > 0 &&
            row.outstandingAmount !== row.totalAmount
              ? `Balance ${formatInr(row.outstandingAmount)}`
              : undefined,
          status: status(row),
        })}
        columns={columns}
        empty={{
          title: 'No sales yet',
          icon: ReceiptIndianRupeeIcon,
          action: newSale,
        }}
        error={salesQuery.error}
        hasMore={salesQuery.hasNextPage}
        loading={salesQuery.isPending}
        loadingMore={salesQuery.isFetchingNextPage}
        onClearFilters={
          list.isFiltered || partyFilter.id
            ? () => {
                list.clear()
                if (partyFilter.id) onClearPartyFilter()
              }
            : undefined
        }
        onLoadMore={() => void salesQuery.fetchNextPage()}
        onOpen={(row) => onViewChange(row.id)}
        onRetry={() => void salesQuery.refetch()}
        rowClassName={(row) =>
          row.status === 'cancelled' ? 'text-muted-foreground' : undefined
        }
        rowKey={(row) => row.id}
        rowLabel={(row) => row.invoiceNumber}
        rows={rows}
      />

      <VoucherPreviewSheet
        actionsFor={({ invoice }) =>
          invoice
            ? {
                primary: actions.primary(invoice),
                menu: actions.menu(invoice, true),
              }
            : { menu: [] }
        }
        intent="view"
        onOpenChange={(open) => {
          if (!open) onViewChange(undefined)
        }}
        open={Boolean(viewId)}
        target={viewId ? { kind: 'sales', id: viewId } : null}
      />
      {actions.dialogs}
    </WorkspacePage>
  )
}
