import * as React from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'

import { VoucherDocumentPaper } from '#/features/documents/components/voucher-document-paper.tsx'
import { InvoiceTemplateControl } from '#/features/documents/components/invoice-template-control.tsx'
import { VoucherPrintToolbar } from '#/features/documents/components/voucher-print-toolbar.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { buildPurchaseBillPrintDocument } from '#/features/purchases/purchase-bill-print-service.ts'
import {
  toPrintCompany,
  toPrintParty,
} from '#/features/documents/voucher-print-mappers.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

import type { InvoiceTemplate } from '#/features/documents/invoice-template.ts'
import type { VoucherPrintDocument } from '#/features/documents/voucher-print-types.ts'

type PurchaseBillPrintViewProps = {
  billId: string
  autoprint?: boolean
  initialDocument?: VoucherPrintDocument | null
}

export function PurchaseBillPrintView({
  billId,
  autoprint,
  initialDocument,
}: PurchaseBillPrintViewProps) {
  const trpc = useTRPC()
  const { companyId, company, isReady } = useWorkspace()

  const billQuery = useQuery({
    ...trpc.purchases.getById.queryOptions(
      companyId && isReady
        ? {
            companyId,
            id: billId,
          }
        : skipToken,
    ),
    enabled: !initialDocument && Boolean(billId),
  })
  const partiesQuery = useQuery({
    ...trpc.parties.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
    enabled: !initialDocument,
  })
  const itemsQuery = useQuery({
    ...trpc.inventory.listItems.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
    enabled: !initialDocument,
  })

  const bill = billQuery.data
  const supplier = (partiesQuery.data ?? []).find(
    (party) => party.id === bill?.supplierId,
  )
  const itemById = React.useMemo(
    () => new Map((itemsQuery.data ?? []).map((item) => [item.id, item])),
    [itemsQuery.data],
  )

  const printDoc = React.useMemo(() => {
    if (initialDocument) return initialDocument
    if (!bill || !company || !supplier) return null
    return buildPurchaseBillPrintDocument({
      bill,
      company: toPrintCompany(company),
      supplier: toPrintParty(supplier),
      itemById,
    })
  }, [bill, company, initialDocument, itemById, supplier])

  const [chosenTemplate, setChosenTemplate] =
    React.useState<InvoiceTemplate | null>(null)

  React.useEffect(() => {
    if (autoprint && printDoc) {
      const timer = window.setTimeout(() => window.print(), 300)
      return () => window.clearTimeout(timer)
    }
  }, [autoprint, printDoc])

  if (!printDoc) {
    return (
      <div className="p-8 text-sm text-muted-foreground">Loading bill…</div>
    )
  }

  const savedTemplate = company?.invoiceTemplate ?? printDoc.invoiceTemplate
  const template = chosenTemplate ?? printDoc.invoiceTemplate
  const fullPageHref = `/app/purchases/${billId}/print`

  return (
    <div className="mx-auto min-h-screen max-w-4xl p-4 sm:p-6 print:max-w-none print:p-0">
      <VoucherPrintToolbar
        className="mb-4"
        fullPageHref={fullPageHref}
        pdfHref={`${fullPageHref}?autoprint=1`}
      />
      <InvoiceTemplateControl
        className="mb-4"
        onValueChange={setChosenTemplate}
        savedTemplate={savedTemplate}
        value={template}
      />
      <VoucherDocumentPaper document={printDoc} template={template} />
    </div>
  )
}
