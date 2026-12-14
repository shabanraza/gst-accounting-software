import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { VoucherEntryPage } from '#/features/accounting/components/voucher-entry-page.tsx'

const searchSchema = z.object({
  fromDocument: z.string().uuid().optional().catch(undefined),
  edit: z.string().uuid().optional().catch(undefined),
})

export const Route = createFileRoute('/app/sales/new')({
  validateSearch: searchSchema,
  component: NewSalesVoucherRoute,
})

function NewSalesVoucherRoute() {
  const { fromDocument, edit } = Route.useSearch()

  return (
    <VoucherEntryPage
      editInvoiceId={edit}
      key={edit}
      mode="sales"
      sourceDocumentId={fromDocument}
    />
  )
}
