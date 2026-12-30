import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  BanIcon,
  ClipboardListIcon,
  PackageCheckIcon,
  PlusIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import { ConfirmDialog } from '#/components/confirm-dialog.tsx'
import { DataList } from '#/components/list-page/data-list.tsx'
import type { ListColumn } from '#/components/list-page/data-list.tsx'
import { ListToolbar } from '#/components/list-page/list-toolbar.tsx'
import { PeriodFilter } from '#/components/list-page/period-filter.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { OrderFormSheet } from '#/features/documents/components/order-form-sheet.tsx'
import type { OrderFormValues } from '#/features/documents/components/order-form-sheet.tsx'
import { OrderViewSheet } from '#/features/documents/components/order-view-sheet.tsx'
import { buildOrderPrintDocument } from '#/features/documents/order-print-service.ts'
import {
  toPrintCompany,
  toPrintParty,
} from '#/features/documents/voucher-print-mappers.ts'
import { useItemsList } from '#/features/masters/use-master-data.ts'
import { filterOrders, sumAmounts } from '#/features/documents/order-list.ts'
import { ReceiveGoodsDialog } from '#/features/purchases/components/receive-goods-dialog.tsx'
import type { PurchaseOrderRecord } from '#/features/purchases/purchase-order-service.ts'
import { workflowStatusBadgeIntent } from '#/lib/badge-intent.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { ALL_TIME, resolvePeriod } from '#/lib/list-period.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

type OrderTab = 'all' | PurchaseOrderRecord['status']

const statusLabels: Record<PurchaseOrderRecord['status'], string> = {
  open: 'Open',
  closed: 'Received',
  cancelled: 'Cancelled',
}

const tabs: Array<{ value: OrderTab; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'open', label: 'Open' },
  { value: 'closed', label: 'Received' },
  { value: 'cancelled', label: 'Cancelled' },
]

export function PurchaseOrdersPanel() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { activeFinancialYearId, company, companyId, isReady } = useWorkspace()
  const [creating, setCreating] = React.useState(false)
  const [receiveId, setReceiveId] = React.useState<string | null>(null)
  const [cancelTarget, setCancelTarget] =
    React.useState<PurchaseOrderRecord | null>(null)
  const [viewId, setViewId] = React.useState<string | null>(null)
  const [tab, setTab] = React.useState<OrderTab>('all')
  const [period, setPeriod] = React.useState(ALL_TIME)
  const [search, setSearch] = React.useState('')

  const input = companyId && isReady ? { companyId } : skipToken
  const ordersQuery = useQuery(trpc.purchaseOrders.list.queryOptions(input))
  const partiesQuery = useQuery(trpc.parties.list.queryOptions(input))
  const createOrder = useMutation(trpc.purchaseOrders.create.mutationOptions())
  const cancelOrder = useMutation(trpc.purchaseOrders.cancel.mutationOptions())
  const refresh = () =>
    queryClient.invalidateQueries({ queryKey: trpc.purchaseOrders.pathKey() })

  const partyName = (id: string) =>
    partiesQuery.data?.find((party) => party.id === id)?.name ?? ''
  const orders = ordersQuery.data ?? []
  const rows = filterOrders(
    orders.filter((row) => tab === 'all' || row.status === tab),
    { search, range: resolvePeriod(period, localCalendarDate()) },
    (row) => ({
      number: row.orderNumber,
      party: partyName(row.supplierId),
      date: row.orderDate,
    }),
  )
  const open = rows.filter((row) => row.status === 'open')
  const viewed = orders.find((row) => row.id === viewId)

  const items = useItemsList().data
  const paper = (row: PurchaseOrderRecord) => {
    const party = partiesQuery.data?.find(
      (entry) => entry.id === row.supplierId,
    )
    return company && party
      ? buildOrderPrintDocument({
          type: 'purchase_order',
          order: { ...row, number: row.orderNumber, date: row.orderDate },
          company: toPrintCompany(company),
          party: toPrintParty(party),
          hsnCode: (id) => items.find((item) => item.id === id)?.hsnCode ?? '',
        })
      : undefined
  }

  const status = (row: PurchaseOrderRecord) => (
    <Badge
      variant={
        row.status === 'cancelled'
          ? 'neutral'
          : workflowStatusBadgeIntent(row.status)
      }
    >
      {statusLabels[row.status]}
    </Badge>
  )

  const menu = (row: PurchaseOrderRecord, inView = false): RowActions =>
    row.status === 'open'
      ? [
          !inView && {
            label: 'Receive goods',
            icon: PackageCheckIcon,
            onSelect: () => setReceiveId(row.id),
          },
          {
            label: 'Cancel order',
            icon: BanIcon,
            destructive: true,
            onSelect: () => setCancelTarget(row),
          },
        ]
      : []

  async function save(values: OrderFormValues) {
    if (!companyId) return false
    try {
      const order = await createOrder.mutateAsync({
        companyId,
        supplierId: values.partyId,
        orderNumber: values.number || undefined,
        financialYearId: activeFinancialYearId ?? undefined,
        orderDate: values.date,
        narration: values.narration || undefined,
        dueDate: values.dueDate,
        lines: values.lines.map(({ item, quantity, rate, gstRate, note }) => ({
          quantity,
          rate,
          gstRate,
          note,
          itemId: item.id,
          description: item.name,
          unit: item.baseUnit,
        })),
      })
      await refresh()
      toast.success(`Purchase order ${order.orderNumber} saved`)
      setCreating(false)
      return true
    } catch (error) {
      toastActionError(error, 'Could not save the order')
      return false
    }
  }

  async function cancel(order: PurchaseOrderRecord) {
    if (!companyId) return
    try {
      await cancelOrder.mutateAsync({ companyId, orderId: order.id })
      await refresh()
      toast.success(`Purchase order ${order.orderNumber} cancelled`)
    } catch (error) {
      toastActionError(error, 'Could not cancel the order')
    }
  }

  const columns: Array<ListColumn<PurchaseOrderRecord>> = [
    { id: 'number', header: 'Order no.', cell: (row) => row.orderNumber },
    {
      id: 'date',
      header: 'Date',
      cell: (row) => formatMediumDate(row.orderDate),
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

  const newButton = (
    <Button onClick={() => setCreating(true)} size="lg" type="button">
      <PlusIcon data-icon="inline-start" />
      New purchase order
    </Button>
  )
  const isFiltered = search !== '' || period.preset !== 'all' || tab !== 'all'

  return (
    <WorkspacePage actions={newButton} title="Purchase orders">
      <SummaryStrip
        figures={[
          { label: 'Open orders', value: open.length },
          { label: 'To receive', value: formatInr(sumAmounts(open)) },
          {
            label: 'Received',
            value: formatInr(
              sumAmounts(rows.filter((row) => row.status === 'closed')),
            ),
          },
        ]}
        loading={ordersQuery.isPending}
      />
      <ListToolbar
        onSearchChange={setSearch}
        onTabChange={setTab}
        search={search}
        searchPlaceholder="Search order no. or supplier"
        tab={tab}
        tabs={tabs}
      >
        <PeriodFilter onChange={setPeriod} value={period} />
      </ListToolbar>
      <DataList
        actions={menu}
        card={(row) => ({
          title: partyName(row.supplierId),
          subtitle: `${row.orderNumber} · ${formatMediumDate(row.orderDate)}`,
          amount: formatInr(row.totalAmount),
          status: status(row),
        })}
        columns={columns}
        empty={{
          title: 'No purchase orders yet',
          icon: ClipboardListIcon,
          action: newButton,
        }}
        error={ordersQuery.error}
        loading={ordersQuery.isPending}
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
        onRetry={() => void ordersQuery.refetch()}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.orderNumber}
        rows={rows}
      />

      <OrderViewSheet
        onClose={() => setViewId(null)}
        order={
          viewed
            ? {
                number: viewed.orderNumber,
                partyName: partyName(viewed.supplierId),
                date: viewed.orderDate,
                status: status(viewed),
                narration: viewed.narration,
                totalAmount: viewed.totalAmount,
                lines: viewed.lines,
                document: paper(viewed),
                primary:
                  viewed.status === 'open' ? (
                    <Button
                      onClick={() => setReceiveId(viewed.id)}
                      type="button"
                    >
                      <PackageCheckIcon data-icon="inline-start" />
                      Receive goods
                    </Button>
                  ) : undefined,
                menu: menu(viewed, true),
              }
            : null
        }
      />
      {creating ? (
        <OrderFormSheet
          onClose={() => setCreating(false)}
          onSave={save}
          saving={createOrder.isPending}
          type="purchase_order"
          title="New purchase order"
        />
      ) : null}
      {receiveId ? (
        <ReceiveGoodsDialog
          onClose={() => setReceiveId(null)}
          orderId={receiveId}
          orders={orders.filter((row) => row.status === 'open')}
          partyName={partyName}
        />
      ) : null}
      <ConfirmDialog
        confirmLabel="Cancel order"
        description="The order is closed and goods can no longer be received against it."
        keepLabel="Keep order"
        onClose={() => setCancelTarget(null)}
        onConfirm={() => {
          if (cancelTarget) void cancel(cancelTarget)
        }}
        open={cancelTarget !== null}
        title={`Cancel order ${cancelTarget?.orderNumber ?? ''}?`}
      />
    </WorkspacePage>
  )
}
