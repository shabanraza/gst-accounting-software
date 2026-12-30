import * as React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  FilePlusIcon,
  FileTextIcon,
  PauseIcon,
  PlayIcon,
  Repeat2Icon,
  SquareIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import { ConfirmDialog } from '#/components/confirm-dialog.tsx'
import { DataList } from '#/components/list-page/data-list.tsx'
import type { ListColumn } from '#/components/list-page/data-list.tsx'
import { ListToolbar } from '#/components/list-page/list-toolbar.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { sumAmounts } from '#/features/documents/order-list.ts'
import { frequencyLabels } from '#/features/sales/components/repeat-invoice-dialog.tsx'
import { isRecurringDue } from '#/features/sales/recurring-invoice-service.ts'
import type { RecurringInvoiceRecord } from '#/features/sales/recurring-invoice-service.ts'
import { recurringInvoiceBadgeIntent } from '#/lib/badge-intent.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

type RecurringTab = 'all' | 'due' | 'active' | 'paused' | 'ended'

const tabs: Array<{ value: RecurringTab; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'due', label: 'Due' },
  { value: 'active', label: 'Active' },
  { value: 'paused', label: 'Paused' },
  { value: 'ended', label: 'Stopped' },
]

function statusLabel(record: RecurringInvoiceRecord, due: boolean) {
  if (record.status === 'ended') return 'Stopped'
  if (record.status === 'paused') return 'Paused'
  return due ? 'Due' : 'Active'
}

export function RecurringInvoicesPanel() {
  const trpc = useTRPC()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const { companyId, isReady } = useWorkspace()
  const [stopTarget, setStopTarget] =
    React.useState<RecurringInvoiceRecord | null>(null)
  const [tab, setTab] = React.useState<RecurringTab>('all')
  const [search, setSearch] = React.useState('')
  const listQuery = useQuery(
    trpc.recurringInvoices.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const generate = useMutation(
    trpc.recurringInvoices.generate.mutationOptions(),
  )
  const setStatus = useMutation(
    trpc.recurringInvoices.setStatus.mutationOptions(),
  )
  const busy = generate.isPending || setStatus.isPending

  const today = listQuery.data?.today ?? ''
  const records = listQuery.data?.records ?? []
  const isDue = (record: RecurringInvoiceRecord) =>
    isRecurringDue(record, today)
  const term = search.trim().toLowerCase()
  const rows = records.filter(
    (record) =>
      (tab === 'all' ||
        (tab === 'due' ? isDue(record) : record.status === tab)) &&
      record.customerName.toLowerCase().includes(term),
  )
  const active = records.filter((record) => record.status === 'active')

  const refresh = () =>
    Promise.all(
      [
        trpc.recurringInvoices.pathKey(),
        trpc.sales.pathKey(),
        trpc.inventory.pathKey(),
        trpc.dashboard.pathKey(),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    )

  const openSale = (id: string) =>
    void navigate({ to: '/app/sales', search: { view: id } })

  async function handleGenerate(record: RecurringInvoiceRecord) {
    if (!companyId || busy) return
    try {
      const { invoice } = await generate.mutateAsync({
        companyId,
        id: record.id,
      })
      await refresh()
      toast.success(`Sale ${invoice.invoiceNumber} saved`, {
        action: { label: 'Open', onClick: () => openSale(invoice.id) },
      })
    } catch (error) {
      toastActionError(error, 'Could not make the sale')
    }
  }

  async function handleStatus(
    record: RecurringInvoiceRecord,
    status: 'active' | 'paused' | 'ended',
  ) {
    if (!companyId || busy) return
    try {
      await setStatus.mutateAsync({ companyId, id: record.id, status })
      await refresh()
      toast.success(
        { active: 'Resumed', paused: 'Paused', ended: 'Stopped' }[status],
      )
    } catch (error) {
      toastActionError(error, 'Could not update the recurring sale')
    }
  }

  const status = (record: RecurringInvoiceRecord) => (
    <Badge
      variant={recurringInvoiceBadgeIntent({
        status: record.status,
        due: isDue(record),
      })}
    >
      {statusLabel(record, isDue(record))}
    </Badge>
  )
  const repeats = (record: RecurringInvoiceRecord) =>
    `${frequencyLabels[record.frequency]}${
      record.endDate ? ` until ${formatMediumDate(record.endDate)}` : ''
    }`

  const menu = (record: RecurringInvoiceRecord): RowActions => [
    isDue(record) && {
      label: 'Make sale now',
      icon: FilePlusIcon,
      disabled: busy,
      onSelect: () => void handleGenerate(record),
    },
    record.lastInvoiceId !== null && {
      label: 'Open last sale',
      icon: FileTextIcon,
      onSelect: () => openSale(record.lastInvoiceId ?? ''),
    },
    record.status === 'active' && {
      label: 'Pause',
      icon: PauseIcon,
      disabled: busy,
      onSelect: () => void handleStatus(record, 'paused'),
    },
    record.status === 'paused' && {
      label: 'Resume',
      icon: PlayIcon,
      disabled: busy,
      onSelect: () => void handleStatus(record, 'active'),
    },
    record.status !== 'ended' && {
      label: 'Stop',
      icon: SquareIcon,
      destructive: true,
      disabled: busy,
      onSelect: () => setStopTarget(record),
    },
  ]

  const columns: Array<ListColumn<RecurringInvoiceRecord>> = [
    {
      id: 'party',
      header: 'Customer',
      className: 'max-w-0 w-1/3 truncate',
      cell: (record) => record.customerName,
    },
    { id: 'repeats', header: 'Repeats', cell: repeats },
    {
      id: 'next',
      header: 'Next sale',
      cell: (record) =>
        record.status === 'ended' ? '—' : formatMediumDate(record.nextRunDate),
    },
    {
      id: 'last',
      header: 'Last sale',
      cell: (record) => record.lastInvoiceNumber || '—',
    },
    { id: 'status', header: 'Status', cell: status },
    {
      id: 'total',
      header: 'Amount',
      align: 'right',
      className: 'font-medium',
      cell: (record) => formatInr(record.totalAmount),
    },
  ]

  return (
    <WorkspacePage title="Recurring sales">
      <SummaryStrip
        figures={[
          { label: 'Active', value: active.length },
          {
            label: 'Due now',
            value: formatInr(sumAmounts(records.filter(isDue))),
            tone: records.some(isDue) ? 'alert' : 'default',
          },
          {
            label: 'Paused',
            value: records.filter((record) => record.status === 'paused')
              .length,
          },
        ]}
        loading={listQuery.isPending}
      />
      <ListToolbar
        onSearchChange={setSearch}
        onTabChange={setTab}
        search={search}
        searchPlaceholder="Search customer"
        tab={tab}
        tabs={tabs}
      />
      <DataList
        actions={menu}
        card={(record) => ({
          title: record.customerName,
          subtitle: `${repeats(record)}${
            record.status === 'ended'
              ? ''
              : ` · next ${formatMediumDate(record.nextRunDate)}`
          }`,
          amount: formatInr(record.totalAmount),
          status: status(record),
        })}
        columns={columns}
        empty={{
          title: 'No recurring sales yet',
          icon: Repeat2Icon,
          action: (
            <Button asChild size="lg" variant="outline">
              <Link to="/app/sales">Go to sales</Link>
            </Button>
          ),
        }}
        error={listQuery.error}
        loading={listQuery.isPending}
        onClearFilters={
          search || tab !== 'all'
            ? () => {
                setSearch('')
                setTab('all')
              }
            : undefined
        }
        onOpen={(record) => {
          if (record.lastInvoiceId) openSale(record.lastInvoiceId)
        }}
        onRetry={() => void listQuery.refetch()}
        rowKey={(record) => record.id}
        rowLabel={(record) => record.customerName}
        rows={rows}
      />
      <ConfirmDialog
        confirmLabel="Stop repeating"
        description="No more sales will be made from it. Sales already made stay as they are."
        keepLabel="Keep it"
        onClose={() => setStopTarget(null)}
        onConfirm={() => {
          if (stopTarget) void handleStatus(stopTarget, 'ended')
        }}
        open={stopTarget !== null}
        title={`Stop repeating for ${stopTarget?.customerName ?? ''}?`}
      />
    </WorkspacePage>
  )
}
