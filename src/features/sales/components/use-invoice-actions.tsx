import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import {
  BanIcon,
  CopyIcon,
  IndianRupeeIcon,
  PencilIcon,
  PrinterIcon,
  Repeat2Icon,
  TruckIcon,
  Undo2Icon,
} from 'lucide-react'
import { toast } from 'sonner'

import { ConfirmDialog } from '#/components/confirm-dialog.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { Button } from '#/components/ui/button.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useRefreshVouchers } from '#/features/documents/components/use-refresh-vouchers.ts'
import { EWayBillDialog } from '#/features/eway-bill/components/eway-bill-dialog.tsx'
import type { EWayBillTarget } from '#/features/eway-bill/components/eway-bill-dialog.tsx'
import { PaymentVoucherSheet } from '#/features/payments/components/payment-voucher-sheet.tsx'
import { RepeatInvoiceDialog } from '#/features/sales/components/repeat-invoice-dialog.tsx'
import type { RepeatInvoiceTarget } from '#/features/sales/components/repeat-invoice-dialog.tsx'
import type { SalesInvoiceRecord } from '#/features/sales/sales-invoice-service.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

type Invoice = Pick<
  SalesInvoiceRecord,
  | 'id'
  | 'invoiceNumber'
  | 'invoiceDate'
  | 'customerId'
  | 'status'
  | 'paymentMode'
  | 'outstandingAmount'
  | 'totalAmount'
>

function hasSettlement(invoice: Invoice) {
  return (
    invoice.paymentMode === 'credit' &&
    invoice.outstandingAmount !== invoice.totalAmount
  )
}

/** What can be done with a sale, for its row menu and its open view. */
export function useInvoiceActions() {
  const trpc = useTRPC()
  const navigate = useNavigate()
  const refresh = useRefreshVouchers()
  const { companyId } = useWorkspace()
  const [cancelTarget, setCancelTarget] = React.useState<Invoice | null>(null)
  const [payTarget, setPayTarget] = React.useState<Invoice | null>(null)
  const [repeatTarget, setRepeatTarget] =
    React.useState<RepeatInvoiceTarget | null>(null)
  const [eWayBillTarget, setEWayBillTarget] =
    React.useState<EWayBillTarget | null>(null)

  const cancelInvoice = useMutation({
    ...trpc.sales.cancelInvoice.mutationOptions(),
    onSuccess: async (invoice) => {
      toast.success(`Sale ${invoice.invoiceNumber} cancelled`)
      await refresh()
    },
    onError: (error) => toastActionError(error, 'Could not cancel the sale'),
  })

  function canReceive(invoice: Invoice) {
    return (
      invoice.status !== 'cancelled' && Number(invoice.outstandingAmount) > 0
    )
  }

  function menu(invoice: Invoice, inView = false): RowActions {
    const live = invoice.status !== 'cancelled'
    return [
      !inView &&
        canReceive(invoice) && {
          label: 'Receive payment',
          icon: IndianRupeeIcon,
          onSelect: () => setPayTarget(invoice),
        },
      live && {
        label: 'Edit',
        icon: PencilIcon,
        onSelect: () => {
          if (hasSettlement(invoice)) {
            toast.error(
              `${invoice.invoiceNumber} has a payment or return against it. Cancel that first, then edit the sale.`,
            )
            return
          }
          void navigate({ to: '/app/sales/new', search: { edit: invoice.id } })
        },
      },
      !inView && {
        label: 'Print',
        icon: PrinterIcon,
        onSelect: () =>
          void navigate({
            to: '/app/sales/$invoiceId/print',
            params: { invoiceId: invoice.id },
          }),
      },
      {
        label: 'Make a copy',
        icon: CopyIcon,
        onSelect: () =>
          void navigate({ to: '/app/sales/new', search: { copy: invoice.id } }),
      },
      live && {
        label: 'Sale return',
        icon: Undo2Icon,
        onSelect: () =>
          void navigate({
            to: '/app/returns',
            search: { mode: 'sales', document: invoice.id },
          }),
      },
      live && {
        label: 'Repeat',
        icon: Repeat2Icon,
        onSelect: () => setRepeatTarget(invoice),
      },
      live && {
        label: 'E-way bill',
        icon: TruckIcon,
        onSelect: () =>
          setEWayBillTarget({
            kind: 'invoice',
            id: invoice.id,
            number: invoice.invoiceNumber,
          }),
      },
      live && {
        label: 'Cancel sale',
        icon: BanIcon,
        destructive: true,
        disabled: cancelInvoice.isPending,
        onSelect: () => setCancelTarget(invoice),
      },
    ]
  }

  function primary(invoice: Invoice) {
    return canReceive(invoice) ? (
      <Button onClick={() => setPayTarget(invoice)} type="button">
        <IndianRupeeIcon data-icon="inline-start" />
        Receive payment
      </Button>
    ) : undefined
  }

  const dialogs = (
    <>
      {payTarget ? (
        <PaymentVoucherSheet
          key={payTarget.id}
          kind="receipt"
          onOpenChange={(open) => {
            if (open) return
            setPayTarget(null)
            void refresh()
          }}
          open
          prefill={{
            partyId: payTarget.customerId,
            documentId: payTarget.id,
            amount: payTarget.outstandingAmount,
          }}
        />
      ) : null}
      <EWayBillDialog
        onOpenChange={(open) => {
          if (!open) setEWayBillTarget(null)
        }}
        target={eWayBillTarget}
      />
      <RepeatInvoiceDialog
        onOpenChange={(open) => {
          if (!open) setRepeatTarget(null)
        }}
        target={repeatTarget}
      />
      <ConfirmDialog
        confirmLabel="Cancel sale"
        description="The goods go back into stock and the customer's balance is reversed. This can't be undone."
        keepLabel="Keep sale"
        onClose={() => setCancelTarget(null)}
        onConfirm={() => {
          if (cancelTarget && companyId) {
            cancelInvoice.mutate({ companyId, id: cancelTarget.id })
          }
        }}
        open={cancelTarget !== null}
        title={`Cancel sale ${cancelTarget?.invoiceNumber ?? ''}?`}
      />
    </>
  )

  return { menu, primary, dialogs }
}
