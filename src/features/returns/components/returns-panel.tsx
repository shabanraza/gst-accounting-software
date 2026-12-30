import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { skipToken, useQuery } from '@tanstack/react-query'
import { FileTextIcon, PlusIcon, Undo2Icon } from 'lucide-react'

import { DataList } from '#/components/list-page/data-list.tsx'
import type { ListColumn } from '#/components/list-page/data-list.tsx'
import { ListToolbar } from '#/components/list-page/list-toolbar.tsx'
import { PeriodFilter } from '#/components/list-page/period-filter.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { SummaryStrip } from '#/components/list-page/summary-strip.tsx'
import { Button } from '#/components/ui/button.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { filterOrders, sumAmounts } from '#/features/documents/order-list.ts'
import { ReturnFormSheet } from '#/features/returns/components/return-form-sheet.tsx'
import type { ReturnMode } from '#/features/returns/components/return-form-sheet.tsx'
import { returnReason } from '#/features/returns/return-draft.ts'
import type { CreditDebitNoteRecord } from '#/features/returns/credit-debit-note-service.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { ALL_TIME, resolvePeriod } from '#/lib/list-period.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

const tabs: Array<{ value: ReturnMode; label: string }> = [
  { value: 'sales', label: 'Sale returns' },
  { value: 'purchase', label: 'Purchase returns' },
]

export function ReturnsPanel({
  mode,
  documentId,
  formOpen,
  onModeChange,
  onFormOpenChange,
}: {
  mode: ReturnMode
  /** The sale or bill the form starts from. */
  documentId?: string
  formOpen: boolean
  onModeChange: (mode: ReturnMode) => void
  onFormOpenChange: (open: boolean) => void
}) {
  const trpc = useTRPC()
  const navigate = useNavigate()
  const { companyId, isReady } = useWorkspace()
  const [period, setPeriod] = React.useState(ALL_TIME)
  const [search, setSearch] = React.useState('')
  const isSale = mode === 'sales'

  const input = companyId && isReady ? { companyId } : skipToken
  const notesQuery = useQuery(
    trpc.returns.listCreditDebitNotes.queryOptions(input),
  )
  const partiesQuery = useQuery(trpc.parties.list.queryOptions(input))
  const salesQuery = useQuery(
    trpc.sales.list.queryOptions(isSale ? input : skipToken),
  )
  const purchasesQuery = useQuery(
    trpc.purchases.list.queryOptions(isSale ? skipToken : input),
  )

  const partyName = (id: string) =>
    partiesQuery.data?.find((party) => party.id === id)?.name ?? ''
  const billNumber = (row: CreditDebitNoteRecord) =>
    (isSale
      ? salesQuery.data?.find((sale) => sale.id === row.referenceDocumentId)
          ?.invoiceNumber
      : purchasesQuery.data?.find((bill) => bill.id === row.referenceDocumentId)
          ?.supplierBillNumber) ?? ''
  const rows = filterOrders(
    (notesQuery.data ?? []).filter(
      (note) => note.noteType === (isSale ? 'credit' : 'debit'),
    ),
    { search, range: resolvePeriod(period, localCalendarDate()) },
    (row) => ({
      number: `${row.noteNumber} ${billNumber(row)}`,
      party: partyName(row.partyId),
      date: row.noteDate,
    }),
  )

  const openDocument = (row: CreditDebitNoteRecord) => {
    if (!row.referenceDocumentId) return
    void navigate({
      to: isSale ? '/app/sales' : '/app/purchases',
      search: { view: row.referenceDocumentId },
    })
  }
  const menu = (row: CreditDebitNoteRecord): RowActions => [
    row.referenceDocumentId !== null && {
      label: isSale ? 'Open sale' : 'Open purchase bill',
      icon: FileTextIcon,
      onSelect: () => openDocument(row),
    },
  ]

  const columns: Array<ListColumn<CreditDebitNoteRecord>> = [
    {
      id: 'number',
      header: isSale ? 'Credit note' : 'Debit note',
      cell: (row) => row.noteNumber,
    },
    {
      id: 'date',
      header: 'Date',
      cell: (row) => formatMediumDate(row.noteDate),
    },
    {
      id: 'party',
      header: isSale ? 'Customer' : 'Supplier',
      className: 'max-w-0 w-1/3 truncate',
      cell: (row) => partyName(row.partyId),
    },
    {
      id: 'document',
      header: isSale ? 'Against sale' : 'Against bill',
      cell: billNumber,
    },
    {
      id: 'reason',
      header: 'Reason',
      className: 'max-w-0 w-1/4 truncate',
      cell: (row) => returnReason(row) || '—',
    },
    {
      id: 'total',
      header: 'Amount',
      align: 'right',
      className: 'font-medium',
      cell: (row) => formatInr(row.totalAmount),
    },
  ]

  const newButton = (
    <Button onClick={() => onFormOpenChange(true)} size="lg" type="button">
      <PlusIcon data-icon="inline-start" />
      {isSale ? 'New sale return' : 'New purchase return'}
    </Button>
  )
  const isFiltered = search !== '' || period.preset !== 'all'

  return (
    <WorkspacePage actions={newButton} title="Returns">
      <SummaryStrip
        figures={[
          {
            label: isSale ? 'Returned by customers' : 'Returned to suppliers',
            value: formatInr(sumAmounts(rows)),
          },
          {
            label: 'GST in returns',
            value: formatInr(
              sumAmounts(
                rows.map((row) => ({ totalAmount: row.totalGstAmount })),
              ),
            ),
          },
          { label: 'Returns', value: rows.length },
        ]}
        loading={notesQuery.isPending}
      />
      <ListToolbar
        onSearchChange={setSearch}
        onTabChange={onModeChange}
        search={search}
        searchPlaceholder={
          isSale ? 'Search number or customer' : 'Search number or supplier'
        }
        tab={mode}
        tabs={tabs}
      >
        <PeriodFilter onChange={setPeriod} value={period} />
      </ListToolbar>
      <DataList
        actions={menu}
        card={(row) => ({
          title: partyName(row.partyId),
          subtitle: `${row.noteNumber} · ${formatMediumDate(row.noteDate)}`,
          amount: formatInr(row.totalAmount),
          amountNote: billNumber(row),
        })}
        columns={columns}
        empty={{
          title: isSale ? 'No sale returns yet' : 'No purchase returns yet',
          icon: Undo2Icon,
          action: newButton,
        }}
        error={notesQuery.error}
        loading={notesQuery.isPending}
        onClearFilters={
          isFiltered
            ? () => {
                setSearch('')
                setPeriod(ALL_TIME)
              }
            : undefined
        }
        onOpen={openDocument}
        onRetry={() => void notesQuery.refetch()}
        rowKey={(row) => row.id}
        rowLabel={(row) => row.noteNumber}
        rows={rows}
      />
      {formOpen ? (
        <ReturnFormSheet
          documentId={documentId}
          key={`${mode}-${documentId ?? ''}`}
          mode={mode}
          onClose={() => onFormOpenChange(false)}
        />
      ) : null}
    </WorkspacePage>
  )
}
