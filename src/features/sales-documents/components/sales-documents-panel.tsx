import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  ChevronDownIcon,
  FileTextIcon,
  MessageCircleIcon,
  ReceiptIndianRupeeIcon,
  TruckIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import { DataList } from '#/components/list-page/data-list.tsx'
import type { ListColumn } from '#/components/list-page/data-list.tsx'
import { ListToolbar } from '#/components/list-page/list-toolbar.tsx'
import { PeriodFilter } from '#/components/list-page/period-filter.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu.tsx'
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
import { whatsappNumber } from '#/features/dashboard/payment-reminder.ts'
import { filterOrders, sumAmounts } from '#/features/documents/order-list.ts'
import { EWayBillDialog } from '#/features/eway-bill/components/eway-bill-dialog.tsx'
import type { EWayBillTarget } from '#/features/eway-bill/components/eway-bill-dialog.tsx'
import type {
  SalesDocumentRecord,
  SalesDocumentType,
} from '#/features/sales-documents/sales-document-service.ts'
import { documentStatusBadgeIntent } from '#/lib/badge-intent.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { ALL_TIME, resolvePeriod } from '#/lib/list-period.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

const typeLabels: Record<SalesDocumentType, string> = {
  quotation: 'Quotation',
  sales_order: 'Sale order',
  delivery_challan: 'Delivery challan',
}
const types = Object.keys(typeLabels) as Array<SalesDocumentType>

const tabs: Array<{ value: 'all' | SalesDocumentType; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'quotation', label: 'Quotations' },
  { value: 'sales_order', label: 'Sale orders' },
  { value: 'delivery_challan', label: 'Challans' },
]

export function SalesDocumentsPanel() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { activeFinancialYearId, company, companyId, isReady } = useWorkspace()
  const [eWayBillTarget, setEWayBillTarget] =
    React.useState<EWayBillTarget | null>(null)
  const [creating, setCreating] = React.useState<SalesDocumentType | null>(null)
  const [viewId, setViewId] = React.useState<string | null>(null)
  const [tab, setTab] = React.useState<'all' | SalesDocumentType>('all')
  const [period, setPeriod] = React.useState(ALL_TIME)
  const [search, setSearch] = React.useState('')

  const input = companyId && isReady ? { companyId } : skipToken
  const documentsQuery = useQuery(trpc.salesDocuments.list.queryOptions(input))
  const partiesQuery = useQuery(trpc.parties.list.queryOptions(input))
  const createDocument = useMutation(
    trpc.salesDocuments.create.mutationOptions(),
  )

  const partyName = (id: string) =>
    partiesQuery.data?.find((party) => party.id === id)?.name ?? ''
  const documents = documentsQuery.data ?? []
  const rows = filterOrders(
    documents.filter((row) => tab === 'all' || row.documentType === tab),
    { search, range: resolvePeriod(period, localCalendarDate()) },
    (row) => ({
      number: row.documentNumber,
      party: partyName(row.customerId),
      date: row.documentDate,
    }),
  )
  const open = rows.filter((row) => row.status === 'open')
  const viewed = documents.find((row) => row.id === viewId)

  const items = useItemsList().data
  const paper = (row: SalesDocumentRecord) => {
    const party = partiesQuery.data?.find(
      (entry) => entry.id === row.customerId,
    )
    return company && party
      ? buildOrderPrintDocument({
          type: row.documentType,
          order: { ...row, number: row.documentNumber, date: row.documentDate },
          company: toPrintCompany(company),
          party: toPrintParty(party),
          hsnCode: (id) => items.find((item) => item.id === id)?.hsnCode ?? '',
        })
      : undefined
  }

  const status = (row: SalesDocumentRecord) => (
    <Badge variant={documentStatusBadgeIntent(row.status)}>
      {row.status === 'open' ? 'Open' : 'Sale made'}
    </Badge>
  )

  const convert = (row: SalesDocumentRecord) =>
    void navigate({ to: '/app/sales/new', search: { fromDocument: row.id } })

  const menu = (row: SalesDocumentRecord, inView = false): RowActions => [
    !inView &&
      row.status === 'open' && {
        label: 'Convert to sale',
        icon: ReceiptIndianRupeeIcon,
        onSelect: () => convert(row),
      },
    row.status === 'converted' &&
      row.convertedToInvoiceId !== null && {
        label: 'Open sale',
        icon: ReceiptIndianRupeeIcon,
        onSelect: () =>
          void navigate({
            to: '/app/sales',
            search: { view: row.convertedToInvoiceId ?? undefined },
          }),
      },
    {
      label: 'Send on WhatsApp',
      icon: MessageCircleIcon,
      onSelect: () => {
        const phone = whatsappNumber(
          partiesQuery.data?.find((party) => party.id === row.customerId)
            ?.contactPhone,
        )
        const text = `${typeLabels[row.documentType]} ${row.documentNumber} from ${company?.tradeName || company?.legalName || ''} for ${formatInr(row.totalAmount)}, dated ${formatMediumDate(row.documentDate)}.`
        window.open(
          `https://wa.me/${phone ?? ''}?text=${encodeURIComponent(text)}`,
          '_blank',
          'noopener,noreferrer',
        )
      },
    },
    row.documentType === 'delivery_challan' && {
      label: 'E-way bill',
      icon: TruckIcon,
      onSelect: () =>
        setEWayBillTarget({
          kind: 'challan',
          id: row.id,
          number: row.documentNumber,
        }),
    },
  ]

  async function save(values: OrderFormValues) {
    if (!companyId || !creating) return false
    try {
      const created = await createDocument.mutateAsync({
        companyId,
        documentType: creating,
        documentNumber: values.number || undefined,
        financialYearId: activeFinancialYearId ?? undefined,
        documentDate: values.date,
        customerId: values.partyId,
        narration: values.narration || undefined,
        dueDate: values.dueDate,
        lines: values.lines.map(({ item, ...line }) => ({
          ...line,
          itemId: item.id,
          description: item.name,
          unit: item.baseUnit,
        })),
      })
      await queryClient.invalidateQueries({
        queryKey: trpc.salesDocuments.pathKey(),
      })
      toast.success(`${typeLabels[creating]} ${created.documentNumber} saved`)
      setCreating(null)
      return true
    } catch (error) {
      toastActionError(error, 'Could not save')
      return false
    }
  }

  const columns: Array<ListColumn<SalesDocumentRecord>> = [
    { id: 'number', header: 'Number', cell: (row) => row.documentNumber },
    {
      id: 'date',
      header: 'Date',
      cell: (row) => formatMediumDate(row.documentDate),
    },
    {
      id: 'party',
      header: 'Customer',
      className: 'max-w-0 w-1/3 truncate',
      cell: (row) => partyName(row.customerId),
    },
    { id: 'type', header: 'Type', cell: (row) => typeLabels[row.documentType] },
    { id: 'status', header: 'Status', cell: status },
    {
      id: 'total',
      header: 'Amount',
      align: 'right',
      className: 'font-medium',
      cell: (row) => formatInr(row.totalAmount),
    },
  ]

  const newButton =
    tab === 'all' ? (
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button size="lg" type="button">
            New
            <ChevronDownIcon data-icon="inline-end" />
          </Button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-auto min-w-44">
          {types.map((type) => (
            <DropdownMenuItem key={type} onSelect={() => setCreating(type)}>
              {typeLabels[type]}
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
    ) : (
      <Button onClick={() => setCreating(tab)} size="lg" type="button">
        New {typeLabels[tab].toLowerCase()}
      </Button>
    )

  const isFiltered = search !== '' || period.preset !== 'all'

  return (
    <WorkspacePage actions={newButton} title="Quotations & orders">
      <SummaryStrip
        figures={[
          { label: 'Open', value: formatInr(sumAmounts(open)) },
          {
            label: 'Turned into sales',
            value: formatInr(
              sumAmounts(rows.filter((row) => row.status === 'converted')),
            ),
            tone: 'money-in',
          },
          { label: 'Waiting', value: open.length },
        ]}
        loading={documentsQuery.isPending}
      />
      <ListToolbar
        onSearchChange={setSearch}
        onTabChange={setTab}
        search={search}
        searchPlaceholder="Search number or customer"
        tab={tab}
        tabs={tabs}
      >
        <PeriodFilter onChange={setPeriod} value={period} />
      </ListToolbar>
      <DataList
        actions={menu}
        card={(row) => ({
          title: partyName(row.customerId),
          subtitle: `${typeLabels[row.documentType]} ${row.documentNumber} · ${formatMediumDate(row.documentDate)}`,
          amount: formatInr(row.totalAmount),
          status: status(row),
        })}
        columns={columns}
        empty={{
          title:
            tab === 'all'
              ? 'No quotations or orders yet'
              : `No ${tabs.find((entry) => entry.value === tab)?.label.toLowerCase()} yet`,
          icon: FileTextIcon,
          action: newButton,
        }}
        error={documentsQuery.error}
        loading={documentsQuery.isPending}
        onClearFilters={
          isFiltered
            ? () => {
                setSearch('')
                setPeriod(ALL_TIME)
              }
            : undefined
        }
        onOpen={(row) => setViewId(row.id)}
        onRetry={() => void documentsQuery.refetch()}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.documentNumber}
        rows={rows}
      />

      <OrderViewSheet
        onClose={() => setViewId(null)}
        order={
          viewed
            ? {
                number: viewed.documentNumber,
                partyName: partyName(viewed.customerId),
                date: viewed.documentDate,
                status: status(viewed),
                narration: viewed.narration,
                totalAmount: viewed.totalAmount,
                lines: viewed.lines,
                document: paper(viewed),
                primary:
                  viewed.status === 'open' ? (
                    <Button onClick={() => convert(viewed)} type="button">
                      <ReceiptIndianRupeeIcon data-icon="inline-start" />
                      Convert to sale
                    </Button>
                  ) : undefined,
                menu: menu(viewed, true),
              }
            : null
        }
      />
      {creating ? (
        <OrderFormSheet
          key={creating}
          onClose={() => setCreating(null)}
          onSave={save}
          saving={createDocument.isPending}
          type={creating}
          title={`New ${typeLabels[creating].toLowerCase()}`}
        />
      ) : null}
      <EWayBillDialog
        onOpenChange={(next) => {
          if (!next) setEWayBillTarget(null)
        }}
        target={eWayBillTarget}
      />
    </WorkspacePage>
  )
}
