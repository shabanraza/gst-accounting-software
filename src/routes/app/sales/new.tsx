import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { VoucherEntryPage } from '#/features/accounting/components/voucher-entry-page.tsx'

const searchSchema = z.object({
  fromDocument: z.string().uuid().optional().catch(undefined),
  edit: z.string().uuid().optional().catch(undefined),
  copy: z.string().uuid().optional().catch(undefined),
  party: z.string().uuid().optional().catch(undefined),
  draft: z.string().uuid().optional().catch(undefined),
})

export const Route = createFileRoute('/app/sales/new')({
  validateSearch: searchSchema,
  component: NewSalesVoucherRoute,
})

function NewSalesVoucherRoute() {
  const { fromDocument, edit, copy, party, draft } = Route.useSearch()

  return (
    <VoucherEntryPage
      copyId={copy}
      draftId={draft}
      editInvoiceId={edit}
      initialPartyId={party}
      key={edit ?? copy ?? draft ?? 'new'}
      mode="sales"
      sourceDocumentId={fromDocument}
    />
  )
}
