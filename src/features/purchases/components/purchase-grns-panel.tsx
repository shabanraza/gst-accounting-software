import * as React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import { skipToken, useQuery } from '@tanstack/react-query'
import { FileTextIcon, PackageCheckIcon, PlusIcon } from 'lucide-react'

import { DataList } from '#/components/list-page/data-list.tsx'
import type { ListColumn } from '#/components/list-page/data-list.tsx'
import { ListToolbar } from '#/components/list-page/list-toolbar.tsx'
import { PeriodFilter } from '#/components/list-page/period-filter.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { OrderViewSheet } from '#/features/documents/components/order-view-sheet.tsx'
import { filterOrders, sumAmounts } from '#/features/documents/order-list.ts'
import { ReceiveGoodsDialog } from '#/features/purchases/components/receive-goods-dialog.tsx'
import type { GrnRecord } from '#/features/purchases/grn-service.ts'
import { workflowStatusBadgeIntent } from '#/lib/badge-intent.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { ALL_TIME, resolvePeriod } from '#/lib/list-period.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

type ReceiptTab = 'all' | 'open' | 'converted'

const statusLabels: Record<GrnRecord['status'], string> = {
  open: 'Bill pending',
  converted: 'Billed',
  cancelled: 'Cancelled',
}

const tabs: Array<{ value: ReceiptTab; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Bill pending' },
  { value: 'converted', label: 'Billed' },
]

export function PurchaseGrnsPanel() {
  const trpc = useTRPC()
  const navigate = useNavigate()
  const { companyId, isReady } = useWorkspace()
  const [receiving, setReceiving] = React.useState(false)
  const [viewId, setViewId] = React.useState<string | null>(null)
  const [tab, setTab] = React.useState<ReceiptTab>('all')
  const [period, setPeriod] = React.useState(ALL_TIME)
  const [search, setSearch] = React.useState('')

  const input = companyId && isReady ? { companyId } : skipToken
  const receiptsQuery = useQuery(trpc.purchaseGrns.list.queryOptions(input))
  const ordersQuery = useQuery(trpc.purchaseOrders.list.queryOptions(input))
  const partiesQuery = useQuery(trpc.parties.list.queryOptions(input))

  const partyName = (id: string) =>
    partiesQuery.data?.find((party) => party.id === id)?.name ?? ''
  const openOrders = (ordersQuery.data ?? []).filter(
    (order) => order.status === 'open',
  )
  const receipts = receiptsQuery.data ?? []
  const rows = filterOrders(
    receipts.filter((row) => tab === 'all' || row.status === tab),
    { search, range: resolvePeriod(period, localCalendarDate()) },
    (row) => ({
      number: row.grnNumber,
      party: partyName(row.supplierId),
      date: row.grnDate,
    }),
  )
  const pending = rows.filter((row) => row.status === 'open')
  const viewed = receipts.find((row) => row.id === viewId)

  const status = (row: GrnRecord) => (
    <Badge variant={workflowStatusBadgeIntent(row.status)}>
      {statusLabels[row.status]}
    </Badge>
  )
  const makeBill = (row: GrnRecord) =>
    void navigate({ to: '/app/purchases/new', search: { fromGrn: row.id } })
  const menu = (row: GrnRecord, inView = false): RowActions => [
    !inView &&
      row.status === 'open' && {
        label: 'Make purchase bill',
        icon: FileTextIcon,
        onSelect: () => makeBill(row),
      },
    row.status === 'converted' &&
      row.convertedToBillId !== null && {
        label: 'Open purchase bill',
        icon: FileTextIcon,
        onSelect: () =>
          void navigate({
            to: '/app/purchases',
            search: { view: row.convertedToBillId ?? undefined },
          }),
      },
  ]

  const columns: Array<ListColumn<GrnRecord>> = [
    { id: 'number', header: 'Receipt no.', cell: (row) => row.grnNumber },
    {
      id: 'date',
      header: 'Date',
      cell: (row) => formatMediumDate(row.grnDate),
    },
    {
      id: 'party',
      header: 'Supplier',
      className: 'max-w-0 w-1/3 truncate',
      cell: (row) => partyName(row.supplierId),
    },
    { id: 'status', header: 'Status', cell: status },
    {
      id: 'total',
      header: 'Amount',
      align: 'right',
      className: 'font-medium',
      cell: (row) => formatInr(row.totalAmount),
    },
  ]

  // Goods come in against an order, so without one the order comes first.
  const receiveButton =
    openOrders.length > 0 || ordersQuery.isPending ? (
      <Button
        disabled={ordersQuery.isPending}
        onClick={() => setReceiving(true)}
        size="lg"
        type="button"
      >
        <PlusIcon data-icon="inline-start" />
        Receive goods
      </Button>
    ) : (
      <Button asChild size="lg">
        <Link to="/app/purchase-orders">
          <PlusIcon data-icon="inline-start" />
          New purchase order
        </Link>
      </Button>
    )
  const isFiltered = search !== '' || period.preset !== 'all' || tab !== 'all'

  return (
    <WorkspacePage actions={receiveButton} title="Goods received">
      <SummaryStrip
        figures={[
          { label: 'Bills pending', value: pending.length },
          { label: 'Goods not billed', value: formatInr(sumAmounts(pending)) },
          {
            label: 'Billed',
            value: formatInr(
              sumAmounts(rows.filter((row) => row.status === 'converted')),
            ),
          },
        ]}
        loading={receiptsQuery.isPending}
      />
      <ListToolbar
        onSearchChange={setSearch}
        onTabChange={setTab}
        search={search}
        searchPlaceholder="Search receipt no. or supplier"
        tab={tab}
        tabs={tabs}
      >
        <PeriodFilter onChange={setPeriod} value={period} />
      </ListToolbar>
      <DataList
        actions={menu}
        card={(row) => ({
          title: partyName(row.supplierId),
          subtitle: `${row.grnNumber} · ${formatMediumDate(row.grnDate)}`,
          amount: formatInr(row.totalAmount),
          status: status(row),
        })}
        columns={columns}
        empty={{
          title: 'No goods received yet',
          icon: PackageCheckIcon,
          action: receiveButton,
        }}
        error={receiptsQuery.error}
        loading={receiptsQuery.isPending}
        onClearFilters={
          isFiltered
            ? () => {
                setSearch('')
                setPeriod(ALL_TIME)
                setTab('all')
              }
            : undefined
        }
        onOpen={(row) => setViewId(row.id)}
        onRetry={() => void receiptsQuery.refetch()}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.grnNumber}
        rows={rows}
      />
      <OrderViewSheet
        onClose={() => setViewId(null)}
        order={
          viewed
            ? {
                number: viewed.grnNumber,
                partyName: partyName(viewed.supplierId),
                date: viewed.grnDate,
                status: status(viewed),
                narration: viewed.narration,
                totalAmount: viewed.totalAmount,
                lines: viewed.lines,
                primary:
                  viewed.status === 'open' ? (
                    <Button onClick={() => makeBill(viewed)} type="button">
                      <FileTextIcon data-icon="inline-start" />
                      Make purchase bill
                    </Button>
                  ) : undefined,
                menu: menu(viewed, true),
              }
            : null
        }
      />
      {receiving ? (
        <ReceiveGoodsDialog
          onClose={() => setReceiving(false)}
          orders={openOrders}
          partyName={partyName}
        />
      ) : null}
    </WorkspacePage>
  )
}
