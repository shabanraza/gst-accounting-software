import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'

import { FormField, focusFirstInvalid } from '#/components/form-field.tsx'
import { Button } from '#/components/ui/button.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog.tsx'
import { Input } from '#/components/ui/input.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import type { PurchaseOrderRecord } from '#/features/purchases/purchase-order-service.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

/** Takes the goods of a purchase order into stock. Mounted while open. */
export function ReceiveGoodsDialog({
  orders,
  orderId: initialOrderId,
  partyName,
  onClose,
}: {
  /** Open purchase orders. */
  orders: Array<PurchaseOrderRecord>
  orderId?: string
  partyName: (id: string) => string
  onClose: () => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, activeFinancialYearId, godowns } = useWorkspace()
  const formRef = React.useRef<HTMLFormElement>(null)
  const [orderId, setOrderId] = React.useState(
    initialOrderId ?? (orders.length === 1 ? orders[0].id : ''),
  )
  const [number, setNumber] = React.useState('')
  const [date, setDate] = React.useState(() => localCalendarDate())
  const [godownName, setGodownName] = React.useState(godowns.at(0)?.name ?? '')
  const [tried, setTried] = React.useState(false)
  const [batches, setBatches] = React.useState<
    Partial<Record<string, { batchNo: string; expiryDate: string }>>
  >({})
  const items = useQuery(
    trpc.inventory.listItems.queryOptions(
      companyId ? { companyId } : skipToken,
    ),
  )
  const batchLines = (
    orders.find((order) => order.id === orderId)?.lines ?? []
  ).filter((line) =>
    items.data?.some((item) => item.id === line.itemId && item.tracksBatch),
  )
  const batchOf = (lineId: string) =>
    batches[lineId] ?? { batchNo: '', expiryDate: '' }
  const receive = useMutation(
    trpc.purchaseGrns.receiveFromPurchaseOrder.mutationOptions(),
  )

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (receive.isPending || !companyId) return
    setTried(true)
    if (
      !orderId ||
      batchLines.some((line) => !batchOf(line.id).batchNo.trim())
    ) {
      focusFirstInvalid(formRef.current)
      return
    }
    try {
      const receipt = await receive.mutateAsync({
        companyId,
        purchaseOrderId: orderId,
        grnNumber: number.trim() || undefined,
        financialYearId: activeFinancialYearId ?? undefined,
        grnDate: date,
        godownName: godownName || undefined,
        batches: batchLines.map((line) => ({
          purchaseOrderLineId: line.id,
          ...batchOf(line.id),
        })),
      })
      await Promise.all(
        [
          trpc.purchaseGrns.pathKey(),
          trpc.purchaseOrders.pathKey(),
          trpc.inventory.pathKey(),
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      )
      toast.success(`${receipt.grnNumber} saved, goods added to stock`)
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not receive the goods')
    }
  }

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      open
    >
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Receive goods</DialogTitle>
          <DialogDescription>
            Everything on the order is added to stock.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4 sm:grid-cols-2"
          id="receive-goods-form"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
          ref={formRef}
        >
          <FormField
            className="sm:col-span-2"
            error={tried && !orderId ? 'Select a purchase order.' : undefined}
            label="Purchase order"
            required
          >
            {(control) => (
              <Select onValueChange={setOrderId} value={orderId}>
                <SelectTrigger {...control} className="w-full">
                  <SelectValue placeholder="Select purchase order" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {orders.map((order) => (
                      <SelectItem key={order.id} value={order.id}>
                        {order.orderNumber} · {partyName(order.supplierId)} ·{' '}
                        {formatInr(order.totalAmount)}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            )}
          </FormField>
          <FormField label="Date">
            {(control) => (
              <DatePicker
                formatValue={formatMediumDate}
                id={control.id}
                onChange={setDate}
                value={date}
              />
            )}
          </FormField>
          <FormField label="Number">
            {(control) => (
              <Input
                {...control}
                maxLength={40}
                onChange={(event) => setNumber(event.target.value)}
                placeholder="Automatic"
                value={number}
              />
            )}
          </FormField>
          {godowns.length > 1 ? (
            <FormField label="Godown">
              {(control) => (
                <Select onValueChange={setGodownName} value={godownName}>
                  <SelectTrigger {...control} className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {godowns.map((godown) => (
                        <SelectItem key={godown.id} value={godown.name}>
                          {godown.name}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              )}
            </FormField>
          ) : null}
          {batchLines.map((line) => (
            <React.Fragment key={line.id}>
              <FormField
                error={
                  tried && !batchOf(line.id).batchNo.trim()
                    ? 'Enter the batch number.'
                    : undefined
                }
                label={`Batch number, ${line.description}`}
                required
              >
                {(control) => (
                  <Input
                    {...control}
                    maxLength={40}
                    onChange={(event) =>
                      setBatches((current) => ({
                        ...current,
                        [line.id]: {
                          ...batchOf(line.id),
                          batchNo: event.target.value,
                        },
                      }))
                    }
                    value={batchOf(line.id).batchNo}
                  />
                )}
              </FormField>
              <FormField label={`Expiry date, ${line.description}`}>
                {(control) => (
                  <Input
                    {...control}
                    onChange={(event) =>
                      setBatches((current) => ({
                        ...current,
                        [line.id]: {
                          ...batchOf(line.id),
                          expiryDate: event.target.value,
                        },
                      }))
                    }
                    type="date"
                    value={batchOf(line.id).expiryDate}
                  />
                )}
              </FormField>
            </React.Fragment>
          ))}
        </form>
        <DialogFooter>
          <Button onClick={onClose} size="lg" type="button" variant="outline">
            Close
          </Button>
          <Button
            disabled={receive.isPending}
            form="receive-goods-form"
            size="lg"
            type="submit"
          >
            {receive.isPending ? 'Saving…' : 'Receive goods'}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
