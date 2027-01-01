import * as React from 'react'
import { Link } from '@tanstack/react-router'
import { CheckCircle2Icon, RotateCwIcon } from 'lucide-react'

import { RowMenu } from '#/components/list-page/row-menu.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import { BillAttachments } from '#/features/documents/components/bill-attachments.tsx'
import { VoucherDocumentPaper } from '#/features/documents/components/voucher-document-paper.tsx'
import { VoucherHistoryList } from '#/features/documents/components/voucher-history-list.tsx'
import { InvoiceShareActions } from '#/features/documents/components/invoice-share-actions.tsx'
import { InvoiceTemplateControl } from '#/features/documents/components/invoice-template-control.tsx'
import { VoucherPrintToolbar } from '#/features/documents/components/voucher-print-toolbar.tsx'
import { useVoucherDocument } from '#/features/documents/components/use-voucher-document.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { invoiceStatusBadgeIntent } from '#/lib/badge-intent.ts'
import { printPaper } from '#/features/documents/print-paper.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { InvoiceTemplate } from '#/features/documents/invoice-template.ts'
import type { PurchaseBillRecord } from '#/features/purchases/purchase-bill-service.ts'
import type { SalesInvoiceRecord } from '#/features/sales/sales-invoice-service.ts'

export type VoucherPreviewTarget =
  | { kind: 'sales'; id: string; number?: string }
  | { kind: 'purchase'; id: string; number?: string }

type VoucherPreviewSheetProps = {
  target: VoucherPreviewTarget | null
  open: boolean
  onOpenChange: (open: boolean) => void
  onDone?: () => void
  /** Called when the user picks "Create another" after saving. */
  onCreateAnother?: () => void
  /**
   * `saved` follows a save and offers what comes next; `view` opens a
   * document from a list, with its actions and history.
   */
  intent?: 'saved' | 'view'
  /** The "⋯" menu of an opened document. */
  actionsFor?: (document: {
    invoice?: SalesInvoiceRecord
    bill?: PurchaseBillRecord
  }) => { primary?: React.ReactNode; menu: RowActions }
}

function DocumentFacts({
  record,
  received,
}: {
  record: SalesInvoiceRecord | PurchaseBillRecord
  received: boolean
}) {
  const due = Number(record.outstandingAmount) > 0
  const tcs = 'tcsAmount' in record ? record.tcsAmount : undefined
  const tds = 'tdsAmount' in record ? record.tdsAmount : undefined
  const salesperson = 'salesperson' in record ? record.salesperson : ''
  const facts = [
    { label: 'Total', value: record.totalAmount },
    ...(tcs && Number(tcs) > 0 ? [{ label: 'TCS', value: tcs }] : []),
    ...(tds && Number(tds) > 0 ? [{ label: 'TDS', value: tds }] : []),
    ...(record.status !== 'cancelled'
      ? [
          {
            label: received ? 'To collect' : 'To pay',
            value: record.outstandingAmount,
            strong: due,
          },
        ]
      : []),
  ]
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2">
      {facts.map((fact) => (
        <div className="flex flex-col" key={fact.label}>
          <dt className="text-xs text-muted-foreground">{fact.label}</dt>
          <dd className="text-lg font-semibold tabular-nums">
            {formatInr(fact.value)}
          </dd>
        </div>
      ))}
      {salesperson ? (
        <div className="flex min-w-0 flex-col">
          <dt className="text-xs text-muted-foreground">Salesperson</dt>
          <dd className="truncate text-lg font-semibold">{salesperson}</dd>
        </div>
      ) : null}
    </dl>
  )
}

export function VoucherPreviewSheet({
  target,
  open,
  onOpenChange,
  onDone,
  onCreateAnother,
  intent = 'saved',
  actionsFor,
}: VoucherPreviewSheetProps) {
  const { companyId, company } = useWorkspace()
  const { invoice, bill, printDocument, isError, refetch } = useVoucherDocument(
    target,
    open,
  )
  const record = invoice ?? bill
  const isSales = target?.kind === 'sales'

  // A pick applies to the voucher it was made on; the next one starts from the default.
  const [chosen, setChosen] = React.useState<{
    key: string
    template: InvoiceTemplate
  } | null>(null)
  const targetKey = target ? `${target.kind}:${target.id}` : ''
  const savedTemplate =
    company?.invoiceTemplate ?? printDocument?.invoiceTemplate
  const template =
    chosen?.key === targetKey ? chosen.template : (savedTemplate ?? 'classic')

  const fullPageHref = !target
    ? '#'
    : isSales
      ? `/app/sales/${target.id}/print`
      : `/app/purchases/${target.id}/print`
  const listHref = isSales ? '/app/sales' : '/app/purchases'
  const createHref = isSales ? '/app/sales/new' : '/app/purchases/new'
  const number =
    invoice?.invoiceNumber ?? bill?.supplierBillNumber ?? target?.number ?? ''
  const cancelled = record?.status === 'cancelled'
  const viewing = intent === 'view'
  const actions =
    viewing && record ? actionsFor?.({ invoice, bill }) : undefined

  return (
    <Sheet onOpenChange={onOpenChange} open={open}>
      <SheetContent
        className="flex w-full max-w-none flex-col gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:w-[min(92vw,60rem)] data-[side=right]:sm:max-w-none"
        onInteractOutside={(event) => {
          // Answering a toast (e.g. the product-updates prompt) must not close the preview.
          if ((event.target as Element | null)?.closest('[data-sonner-toast]')) {
            event.preventDefault()
          }
        }}
        showCloseButton
      >
        <SheetHeader className="shrink-0 border-b px-4 py-4 sm:px-6">
          <div className="flex items-start gap-3 pr-8">
            {viewing ? null : (
              <CheckCircle2Icon className="mt-0.5 size-5 shrink-0 text-success" />
            )}
            <div className="flex min-w-0 flex-col gap-1">
              <SheetTitle className="flex flex-wrap items-center gap-2 text-base">
                {viewing
                  ? number || (isSales ? 'Sale' : 'Purchase')
                  : isSales
                    ? 'Sale saved'
                    : 'Purchase saved'}
                {viewing && record ? (
                  <Badge
                    variant={invoiceStatusBadgeIntent({
                      cancelled,
                      paymentStatus: record.paymentStatus,
                    })}
                  >
                    {cancelled
                      ? 'Cancelled'
                      : record.paymentStatus === 'Pending'
                        ? 'Unpaid'
                        : record.paymentStatus}
                  </Badge>
                ) : null}
              </SheetTitle>
              <SheetDescription className="truncate text-sm">
                {viewing
                  ? record
                    ? `${record.partyNameSnapshot || printDocument?.party.name || ''} · ${formatMediumDate(
                        invoice?.invoiceDate ?? bill?.billDate ?? '',
                      )}`
                    : 'Loading…'
                  : number}
              </SheetDescription>
            </div>
          </div>
        </SheetHeader>

        <div className="min-h-0 flex-1 overflow-y-auto">
          <div className="flex flex-col gap-4 border-b px-4 py-4 sm:px-6">
            {viewing && record ? (
              <DocumentFacts received={isSales} record={record} />
            ) : null}
            <div className="flex flex-wrap items-center gap-2">
              {actions?.primary}
              <VoucherPrintToolbar
                fullPageHref={fullPageHref}
                onPrint={() => printPaper()}
                pdfHref={`${fullPageHref}?autoprint=1`}
                primary={!actions?.primary}
              />
              {invoice && printDocument && companyId && !cancelled ? (
                <InvoiceShareActions
                  amount={printDocument.totalAmount}
                  companyId={companyId}
                  companyName={printDocument.company.legalName}
                  invoiceId={invoice.id}
                  invoiceNumber={number}
                />
              ) : null}
              {actions ? (
                <RowMenu
                  actions={actions.menu}
                  label={`More actions for ${number}`}
                  variant="outline"
                />
              ) : null}
            </div>
          </div>

          <div className="flex flex-col gap-6 px-4 py-5 sm:px-6">
            {printDocument ? (
              <div className="flex flex-col gap-3">
                <InvoiceTemplateControl
                  onValueChange={(next) =>
                    setChosen({ key: targetKey, template: next })
                  }
                  savedTemplate={savedTemplate ?? 'classic'}
                  value={template}
                />
                <div className="overflow-x-auto">
                  <VoucherDocumentPaper
                    className="mx-auto w-full max-w-[794px] shadow-(--elevation-1)"
                    document={printDocument}
                    template={template}
                  />
                </div>
              </div>
            ) : isError ? (
              <div className="flex flex-col items-center gap-3 py-16 text-sm">
                Could not load this document.
                <Button onClick={refetch} type="button" variant="outline">
                  <RotateCwIcon data-icon="inline-start" />
                  Try again
                </Button>
              </div>
            ) : (
              <Skeleton className="mx-auto h-[32rem] w-full max-w-[794px]" />
            )}
            {record && target && companyId ? (
              <BillAttachments
                companyId={companyId}
                documentId={record.id}
                kind={target.kind}
              />
            ) : null}
            {viewing && target && record ? (
              <VoucherHistoryList
                cancelled={cancelled}
                id={target.id}
                kind={target.kind}
              />
            ) : null}
          </div>
        </div>

        {viewing ? null : (
          <SheetFooter className="shrink-0 flex-row flex-wrap justify-end gap-2 border-t px-4 py-3 sm:px-6">
            <Button asChild type="button" variant="outline">
              <Link
                onClick={() => {
                  onOpenChange(false)
                  onDone?.()
                }}
                to={listHref}
              >
                {isSales ? 'All sales' : 'All purchases'}
              </Link>
            </Button>
            <Button asChild type="button">
              <Link
                onClick={() => {
                  onOpenChange(false)
                  onDone?.()
                  onCreateAnother?.()
                }}
                to={createHref}
              >
                {isSales ? 'New sale' : 'New purchase'}
              </Link>
            </Button>
          </SheetFooter>
        )}
      </SheetContent>
    </Sheet>
  )
}
