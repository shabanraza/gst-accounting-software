import { Link } from '@tanstack/react-router'
import { skipToken, useInfiniteQuery, useQuery } from '@tanstack/react-query'
import { PlusIcon, ShoppingBagIcon } from 'lucide-react'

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
import { useBillActions } from '#/features/purchases/components/use-bill-actions.tsx'
import type { PurchaseBillRecord } from '#/features/purchases/purchase-bill-service.ts'
import {
  invoiceStatusBadgeIntent,
  reverseChargeBadgeIntent,
} from '#/lib/badge-intent.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

const tabs: Array<{ value: VoucherTab; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'Pending', label: 'Unpaid' },
  { value: 'Part paid', label: 'Part paid' },
  { value: 'Paid', label: 'Paid' },
]

export function PurchasesPanel({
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
  const actions = useBillActions()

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
  const purchasesQuery = useInfiniteQuery(
    trpc.purchases.list.infiniteQueryOptions(
      companyId && isReady
        ? { companyId, limit: VOUCHER_LIST_PAGE_SIZE, ...list.filter, includeCancelled: list.tab === 'all' }
        : skipToken,
      {
        getNextPageParam: (lastPage) =>
          nextVoucherListCursor(
            lastPage,
            VOUCHER_LIST_PAGE_SIZE,
            (row) => row.billDate,
          ),
      },
    ),
  )
  const summaryQuery = useQuery(
    trpc.purchases.summary.queryOptions(
      companyId && isReady
        ? { companyId, asOf: list.today, ...list.scope }
        : skipToken,
      { placeholderData: (previous) => previous },
    ),
  )
  const rows = purchasesQuery.data?.pages.flat() ?? []

  const partyName = (row: PurchaseBillRecord) =>
    parties.find((party) => party.id === row.supplierId)?.name ??
    row.partyNameSnapshot

  function status(row: PurchaseBillRecord) {
    const cancelled = row.status === 'cancelled'
    return (
      <>
        <Badge
          variant={
            cancelled
              ? 'neutral'
              : invoiceStatusBadgeIntent({ paymentStatus: row.paymentStatus })
          }
        >
          {cancelled
            ? 'Cancelled'
            : row.paymentStatus === 'Pending'
              ? 'Unpaid'
              : row.paymentStatus}
        </Badge>
        {row.reverseCharge ? (
          <Badge variant={reverseChargeBadgeIntent()}>Reverse charge</Badge>
        ) : null}
      </>
    )
  }

  const balance = (row: PurchaseBillRecord) =>
    row.status === 'cancelled' || Number(row.outstandingAmount) === 0
      ? '–'
      : formatInr(row.outstandingAmount)

  const columns: Array<ListColumn<PurchaseBillRecord>> = [
    { id: 'number', header: 'Bill no.', cell: (row) => row.supplierBillNumber },
    {
      id: 'date',
      header: 'Date',
      cell: (row) => formatMediumDate(row.billDate),
    },
    {
      id: 'party',
      header: 'Supplier',
      className: 'max-w-0 w-1/3 truncate',
      cell: partyName,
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
  const newPurchase = (
    <Button asChild size="lg">
      <Link to="/app/purchases/new">
        <PlusIcon data-icon="inline-start" />
        New purchase
      </Link>
    </Button>
  )

  return (
    <WorkspacePage
      actions={
        <div className="flex flex-wrap gap-2">
          <DraftsButton kind="purchase" />
          {newPurchase}
        </div>
      }
      title="Purchases"
    >
      {summaryQuery.isError ? null : (
        <SummaryStrip
          figures={[
            { label: 'Total purchase', value: money(summary?.totalAmount) },
            {
              label: 'Paid',
              value: money(summary?.settledAmount),
              tone: 'money-out',
            },
            ...(Number(summary?.returnedAmount ?? 0) > 0
              ? [{ label: 'Returned', value: money(summary?.returnedAmount) }]
              : []),
            { label: 'To pay', value: money(summary?.outstandingAmount) },
          ]}
          loading={!summary}
        />
      )}
      <ListToolbar
        onSearchChange={list.setSearch}
        onTabChange={list.setTab}
        search={list.search}
        searchPlaceholder="Search bill no. or supplier"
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
          subtitle: `${row.supplierBillNumber} · ${formatMediumDate(row.billDate)}`,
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
          title: 'No purchases yet',
          icon: ShoppingBagIcon,
          action: newPurchase,
        }}
        error={purchasesQuery.error}
        hasMore={purchasesQuery.hasNextPage}
        loading={purchasesQuery.isPending}
        loadingMore={purchasesQuery.isFetchingNextPage}
        onClearFilters={
          list.isFiltered || partyFilter.id
            ? () => {
                list.clear()
                if (partyFilter.id) onClearPartyFilter()
              }
            : undefined
        }
        onLoadMore={() => void purchasesQuery.fetchNextPage()}
        onOpen={(row) => onViewChange(row.id)}
        onRetry={() => void purchasesQuery.refetch()}
        rowClassName={(row) =>
          row.status === 'cancelled' ? 'text-muted-foreground' : undefined
        }
        rowKey={(row) => row.id}
        rowLabel={(row) => row.supplierBillNumber}
        rows={rows}
      />

      <VoucherPreviewSheet
        actionsFor={({ bill }) =>
          bill
            ? {
                primary: actions.primary(bill),
                menu: actions.menu(bill, true),
              }
            : { menu: [] }
        }
        intent="view"
        onOpenChange={(open) => {
          if (!open) onViewChange(undefined)
        }}
        open={Boolean(viewId)}
        target={viewId ? { kind: 'purchase', id: viewId } : null}
      />
      {actions.dialogs}
    </WorkspacePage>
  )
}
