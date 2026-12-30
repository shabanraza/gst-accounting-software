import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { VoucherEntryPage } from '#/features/accounting/components/voucher-entry-page.tsx'

const searchSchema = z.object({
  fromDocument: z.string().uuid().optional().catch(undefined),
  edit: z.string().uuid().optional().catch(undefined),
  copy: z.string().uuid().optional().catch(undefined),
})

export const Route = createFileRoute('/app/sales/new')({
  validateSearch: searchSchema,
  component: NewSalesVoucherRoute,
})

function NewSalesVoucherRoute() {
  const { fromDocument, edit, copy } = Route.useSearch()

  return (
    <VoucherEntryPage
      copyId={copy}
      editInvoiceId={edit}
      key={edit ?? copy ?? 'new'}
      mode="sales"
      sourceDocumentId={fromDocument}
    />
  )
}
