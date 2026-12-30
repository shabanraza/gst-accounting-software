import * as React from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'

import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  toPrintCompany,
  toPrintParty,
} from '#/features/documents/voucher-print-mappers.ts'
import { buildPurchaseBillPrintDocument } from '#/features/purchases/purchase-bill-print-service.ts'
import { buildInvoicePrintDocument } from '#/features/sales/invoice-print-service.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

/** Loads one sale or purchase, and the document it prints as. */
export function useVoucherDocument(
  target: { kind: 'sales' | 'purchase'; id: string } | null,
  open: boolean,
) {
  const trpc = useTRPC()
  const { companyId, company, isReady } = useWorkspace()
  const active = Boolean(open && companyId && isReady && target?.id)
  const input =
    active && target ? { companyId: companyId!, id: target.id } : null

  const salesQuery = useQuery(
    trpc.sales.getById.queryOptions(
      input && target?.kind === 'sales' ? input : skipToken,
    ),
  )
  const purchaseQuery = useQuery(
    trpc.purchases.getById.queryOptions(
      input && target?.kind === 'purchase' ? input : skipToken,
    ),
  )
  const partiesQuery = useQuery(
    trpc.parties.list.queryOptions(
      input ? { companyId: input.companyId } : skipToken,
    ),
  )
  const itemsQuery = useQuery(
    trpc.inventory.listItems.queryOptions(
      input ? { companyId: input.companyId } : skipToken,
    ),
  )

  const invoice = target?.kind === 'sales' ? salesQuery.data : undefined
  const bill = target?.kind === 'purchase' ? purchaseQuery.data : undefined

  const printDocument = React.useMemo(() => {
    if (!company) return null
    const itemById = new Map(
      (itemsQuery.data ?? []).map((item) => [item.id, item]),
    )
    const partyId = invoice?.customerId ?? bill?.supplierId
    const party = (partiesQuery.data ?? []).find(
      (entry) => entry.id === partyId,
    )
    if (!party) return null
    if (invoice) {
      return buildInvoicePrintDocument({
        invoice,
        company: toPrintCompany(company),
        customer: toPrintParty(party),
        itemById,
      })
    }
    return bill
      ? buildPurchaseBillPrintDocument({
          bill,
          company: toPrintCompany(company),
          supplier: toPrintParty(party),
          itemById,
        })
      : null
  }, [bill, company, invoice, itemsQuery.data, partiesQuery.data])

  const queries = [
    target?.kind === 'purchase' ? purchaseQuery : salesQuery,
    partiesQuery,
    itemsQuery,
  ]
  return {
    invoice,
    bill,
    printDocument,
    isError: queries.some((query) => query.isError),
    refetch: () => {
      for (const query of queries) void query.refetch()
    },
  }
}
