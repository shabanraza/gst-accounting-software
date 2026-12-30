import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useMutation } from '@tanstack/react-query'
import {
  BanIcon,
  CopyIcon,
  IndianRupeeIcon,
  PencilIcon,
  PrinterIcon,
  Undo2Icon,
} from 'lucide-react'
import { toast } from 'sonner'

import { ConfirmDialog } from '#/components/confirm-dialog.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import { Button } from '#/components/ui/button.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useRefreshVouchers } from '#/features/documents/components/use-refresh-vouchers.ts'
import { PaymentVoucherSheet } from '#/features/payments/components/payment-voucher-sheet.tsx'
import type { PurchaseBillRecord } from '#/features/purchases/purchase-bill-service.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

type Bill = Pick<
  PurchaseBillRecord,
  | 'id'
  | 'supplierId'
  | 'supplierBillNumber'
  | 'status'
  | 'outstandingAmount'
  | 'totalAmount'
>

/** What can be done with a purchase, for its row menu and its open view. */
export function useBillActions() {
  const trpc = useTRPC()
  const navigate = useNavigate()
  const refresh = useRefreshVouchers()
  const { companyId } = useWorkspace()
  const [cancelTarget, setCancelTarget] = React.useState<Bill | null>(null)
  const [payTarget, setPayTarget] = React.useState<Bill | null>(null)

  const cancelBill = useMutation({
    ...trpc.purchases.cancelBill.mutationOptions(),
    onSuccess: async (bill) => {
      toast.success(`Purchase ${bill.supplierBillNumber} cancelled`)
      await refresh()
    },
    onError: (error) =>
      toastActionError(error, 'Could not cancel the purchase'),
  })

  function canPay(bill: Bill) {
    return bill.status !== 'cancelled' && Number(bill.outstandingAmount) > 0
  }

  /** A bill with money or goods against it can be neither edited nor cancelled. */
  function whenOpen(bill: Bill, action: string, run: () => void) {
    if (bill.outstandingAmount !== bill.totalAmount) {
      toast.error(
        `${bill.supplierBillNumber} has a payment or return against it. Cancel that first, then ${action} the purchase.`,
      )
      return
    }
    run()
  }

  function menu(bill: Bill, inView = false): RowActions {
    const live = bill.status !== 'cancelled'
    return [
      !inView &&
        canPay(bill) && {
          label: 'Make payment',
          icon: IndianRupeeIcon,
          onSelect: () => setPayTarget(bill),
        },
      live && {
        label: 'Edit',
        icon: PencilIcon,
        onSelect: () =>
          whenOpen(
            bill,
            'edit',
            () =>
              void navigate({
                to: '/app/purchases/new',
                search: { edit: bill.id },
              }),
          ),
      },
      !inView && {
        label: 'Print',
        icon: PrinterIcon,
        onSelect: () =>
          void navigate({
            to: '/app/purchases/$billId/print',
            params: { billId: bill.id },
          }),
      },
      {
        label: 'Make a copy',
        icon: CopyIcon,
        onSelect: () =>
          void navigate({
            to: '/app/purchases/new',
            search: { copy: bill.id },
          }),
      },
      live && {
        label: 'Purchase return',
        icon: Undo2Icon,
        onSelect: () =>
          void navigate({
            to: '/app/returns',
            search: { mode: 'purchase', document: bill.id },
          }),
      },
      live && {
        label: 'Cancel purchase',
        icon: BanIcon,
        destructive: true,
        disabled: cancelBill.isPending,
        onSelect: () => whenOpen(bill, 'cancel', () => setCancelTarget(bill)),
      },
    ]
  }

  function primary(bill: Bill) {
    return canPay(bill) ? (
      <Button onClick={() => setPayTarget(bill)} type="button">
        <IndianRupeeIcon data-icon="inline-start" />
        Make payment
      </Button>
    ) : undefined
  }

  const dialogs = (
    <>
      {payTarget ? (
        <PaymentVoucherSheet
          key={payTarget.id}
          kind="payment"
          onOpenChange={(open) => {
            if (open) return
            setPayTarget(null)
            void refresh()
          }}
          open
          prefill={{
            partyId: payTarget.supplierId,
            documentId: payTarget.id,
            amount: payTarget.outstandingAmount,
          }}
        />
      ) : null}
      <ConfirmDialog
        confirmLabel="Cancel purchase"
        description="The goods come out of stock and the supplier's balance is reversed. This can't be undone."
        keepLabel="Keep purchase"
        onClose={() => setCancelTarget(null)}
        onConfirm={() => {
          if (cancelTarget && companyId) {
            cancelBill.mutate({ companyId, id: cancelTarget.id })
          }
        }}
        open={cancelTarget !== null}
        title={`Cancel purchase ${cancelTarget?.supplierBillNumber ?? ''}?`}
      />
    </>
  )

  return { menu, primary, dialogs }
}
