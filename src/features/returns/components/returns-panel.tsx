import * as React from 'react'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import { returnableItems } from '#/features/returns/returnable-items.ts'
import { namesEveryHandset } from '#/features/inventory/item-unit-service.ts'
import type { ImeiPair } from '#/features/inventory/item-unit-service.ts'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Undo2Icon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { ScrollableTabsList } from '#/components/ui/scrollable-tabs-list.tsx'
import { Tabs, TabsTrigger } from '#/components/ui/tabs.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { formatInr } from '#/lib/format-inr.ts'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import {
  requirePositiveQuantity,
  requireSelection,
  requireStateCode,
  requireWorkspace,
} from '#/lib/form-validation.ts'
import { resolveStateCode } from '#/features/accounting/voucher-math.ts'

import { useTRPC } from '#/integrations/trpc/react.ts'

type ReturnLine = {
  description: string
  unit: string
  rate: string
  gstRate: string
  imeis?: Array<ImeiPair> | null
}

export function ReturnsPanel() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, company, ledgerBySystemKey, isReady } = useWorkspace()
  const [mode, setMode] = React.useState<'sales' | 'purchase'>('sales')
  const [documentId, setDocumentId] = React.useState('')
  const [itemId, setItemId] = React.useState('')
  const [quantity, setQuantity] = React.useState('1')
  const [returnDate, setReturnDate] = React.useState(
    new Date().toISOString().slice(0, 10),
  )
  const [message, setMessage] = React.useState<string | null>(null)

  const salesQuery = useQuery(
    trpc.sales.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const purchasesQuery = useQuery(
    trpc.purchases.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const partiesQuery = useQuery(
    trpc.parties.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )

  const postSalesReturn = useMutation(
    trpc.returns.postSalesReturn.mutationOptions(),
  )
  const postPurchaseReturn = useMutation(
    trpc.returns.postPurchaseReturn.mutationOptions(),
  )

  // The lists come without line items, so load the selected document in full.
  const selectedSalesQuery = useQuery({
    ...trpc.sales.getById.queryOptions(
      companyId && isReady
        ? {
            companyId,
            id: documentId,
          }
        : skipToken,
    ),
    enabled: mode === 'sales' && Boolean(documentId),
  })
  const selectedPurchaseQuery = useQuery({
    ...trpc.purchases.getById.queryOptions(
      companyId && isReady
        ? {
            companyId,
            id: documentId,
          }
        : skipToken,
    ),
    enabled: mode === 'purchase' && Boolean(documentId),
  })
  const selectedSales = selectedSalesQuery.data
  const selectedPurchase = selectedPurchaseQuery.data

  // A line with IMEI numbers is returned handset by handset.
  const choices = returnableItems<
    { itemId: string; quantity: string } & ReturnLine
  >((mode === 'sales' ? selectedSales : selectedPurchase)?.lines)
  const chosen =
    choices.find((entry) => entry.line.itemId === itemId) ??
    (choices.length === 1 ? choices[0] : undefined)
  const returningLine = chosen?.line
  const itemsQuery = useQuery(
    trpc.inventory.listItems.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const tracked = itemsQuery.data?.some(
    (item) => item.id === returningLine?.itemId && item.tracksImei,
  )
  // A sale from before tracking has no handsets to name; a bill from before
  // tracking still has to say which numbered handset goes back.
  const isHandsetLine =
    Boolean(returningLine?.imeis?.length) ||
    (mode === 'purchase' && Boolean(tracked))
  const [picked, setPicked] = React.useState<{
    documentId: string
    itemId: string
    imeis: Array<ImeiPair>
  }>({ documentId: '', itemId: '', imeis: [] })
  const imeis =
    picked.documentId === documentId && picked.itemId === returningLine?.itemId
      ? picked.imeis
      : []
  const [pickerOpen, setPickerOpen] = React.useState(false)
  const handsetsQuery = useQuery({
    ...trpc.inventory.listHandsets.queryOptions({
      companyId: companyId ?? '',
    }),
    enabled: Boolean(companyId) && isHandsetLine,
  })
  const returnable = (handsetsQuery.data ?? []).filter(
    (unit) =>
      unit.itemId === returningLine?.itemId &&
      (mode === 'sales'
        ? unit.status === 'sold' && unit.salesInvoiceId === documentId
        : unit.status === 'in_stock' &&
          (unit.purchaseBillId === documentId ||
            (!namesEveryHandset(returningLine) && !unit.purchaseBillId))),
  )

  function selectDocument(id: string) {
    setDocumentId(id)
    setItemId('')
    setQuantity('1')
  }

  async function handleReturn(event: React.FormEvent) {
    event.preventDefault()
    if (!requireWorkspace(companyId, isReady) || !company) return

    const selectedDocumentId = requireSelection(
      documentId,
      mode === 'sales' ? 'a sales invoice' : 'a purchase bill',
    )
    if (!selectedDocumentId) return

    if (choices.length > 0 && !returningLine) {
      toast.error('Select the item being returned.')
      return
    }
    if (isHandsetLine && imeis.length === 0) {
      toast.error('Choose the handsets being returned.')
      return
    }
    const returnQuantity = isHandsetLine
      ? String(imeis.length)
      : requirePositiveQuantity(quantity, 'Return quantity')
    if (!returnQuantity) return

    const companyStateCode = resolveStateCode(company.stateCode)
    if (!requireStateCode(companyStateCode, 'Company state')) return

    setMessage(null)

    try {
      if (mode === 'sales') {
        if (!selectedSales || !returningLine) {
          toast.error('Selected invoice has no line items.')
          return
        }
        const line = returningLine
        const party = (partiesQuery.data ?? []).find(
          (entry) => entry.id === selectedSales.customerId,
        )
        const customerStateCode = resolveStateCode(
          party?.stateCode,
          companyStateCode,
        )
        if (!requireStateCode(customerStateCode, 'Customer state')) return

        if (
          !ledgerBySystemKey.sales ||
          !ledgerBySystemKey.output_gst ||
          !ledgerBySystemKey.customer_receivable
        ) {
          toast.error('Set up default accounts in Chart of accounts first.')
          return
        }

        const salesReturn = await postSalesReturn.mutateAsync({
          companyId,
          companyStateCode,
          customerId: selectedSales.customerId,
          customerStateCode,
          salesInvoiceId: selectedSales.id,
          returnDate,
          salesAccountId: ledgerBySystemKey.sales,
          outputGstAccountId: ledgerBySystemKey.output_gst,
          receivableAccountId: ledgerBySystemKey.customer_receivable,
          stockAccountId: ledgerBySystemKey.stock_in_hand,
          cogsAccountId: ledgerBySystemKey.cogs,
          lines: [
            {
              itemId: line.itemId,
              description: line.description,
              quantity: returnQuantity,
              unit: line.unit,
              rate: line.rate,
              gstRate: line.gstRate,
              imeis: isHandsetLine ? imeis : undefined,
            },
          ],
        })
        setPicked({ documentId: '', itemId: '', imeis: [] })
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: trpc.inventory.pathKey(),
          }),
          queryClient.invalidateQueries({
            queryKey: trpc.sales.pathKey(),
          }),
        ])
        toast.success(
          `Credit note ${salesReturn.noteNumber} posted for ${selectedSales.invoiceNumber}.`,
        )
        setMessage(
          `Credit note ${salesReturn.noteNumber} posted for ${selectedSales.invoiceNumber}`,
        )
      } else {
        if (!selectedPurchase || !returningLine) {
          toast.error('Selected bill has no line items.')
          return
        }
        const line = returningLine
        const party = (partiesQuery.data ?? []).find(
          (entry) => entry.id === selectedPurchase.supplierId,
        )
        const supplierStateCode = resolveStateCode(
          party?.stateCode,
          companyStateCode,
        )
        if (!requireStateCode(supplierStateCode, 'Supplier state')) return

        if (
          !ledgerBySystemKey.purchase ||
          !ledgerBySystemKey.input_gst ||
          !ledgerBySystemKey.supplier_payable
        ) {
          toast.error('Set up default accounts in Chart of accounts first.')
          return
        }

        const purchaseReturn = await postPurchaseReturn.mutateAsync({
          companyId,
          companyStateCode,
          supplierId: selectedPurchase.supplierId,
          supplierStateCode,
          purchaseBillId: selectedPurchase.id,
          returnDate,
          purchaseAccountId: ledgerBySystemKey.purchase,
          inputGstAccountId: ledgerBySystemKey.input_gst,
          payableAccountId: ledgerBySystemKey.supplier_payable,
          stockAccountId: ledgerBySystemKey.stock_in_hand,
          lines: [
            {
              itemId: line.itemId,
              description: line.description,
              quantity: returnQuantity,
              unit: line.unit,
              rate: line.rate,
              gstRate: line.gstRate,
              imeis: isHandsetLine ? imeis : undefined,
            },
          ],
        })
        setPicked({ documentId: '', itemId: '', imeis: [] })
        await Promise.all([
          queryClient.invalidateQueries({
            queryKey: trpc.inventory.pathKey(),
          }),
          queryClient.invalidateQueries({
            queryKey: trpc.purchases.pathKey(),
          }),
        ])
        toast.success(
          `Debit note ${purchaseReturn.noteNumber} posted for ${selectedPurchase.supplierBillNumber}.`,
        )
        setMessage(
          `Debit note ${purchaseReturn.noteNumber} posted for ${selectedPurchase.supplierBillNumber}`,
        )
      }
    } catch (err) {
      toastActionError(err, 'Return failed')
    }
  }

  return (
    <WorkspacePage
      description="Credit notes for sales returns and debit notes for purchase returns. Stock and GST are reversed."
      title="Returns"
    >
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <Undo2Icon className="size-4 text-muted-foreground" />
              Credit / debit note
            </CardTitle>
            <CardDescription>
              Returns one item from the selected invoice or bill.
            </CardDescription>
          </div>
          <Tabs
            onValueChange={(value) => {
              setMode(value as 'sales' | 'purchase')
              selectDocument('')
            }}
            value={mode}
          >
            <ScrollableTabsList>
              <TabsTrigger value="sales">Sales return</TabsTrigger>
              <TabsTrigger value="purchase">Purchase return</TabsTrigger>
            </ScrollableTabsList>
          </Tabs>
        </CardHeader>
        <CardContent>
          <form className="grid max-w-xl gap-4" onSubmit={handleReturn}>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">
                {mode === 'sales' ? 'Sales invoice' : 'Purchase bill'}
              </span>
              <Select onValueChange={selectDocument} value={documentId}>
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Select document" />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    {mode === 'sales'
                      ? (salesQuery.data ?? []).map((row) => (
                          <SelectItem key={row.id} value={row.id}>
                            {row.invoiceNumber} · {formatInr(row.totalAmount)}
                          </SelectItem>
                        ))
                      : (purchasesQuery.data ?? []).map((row) => (
                          <SelectItem key={row.id} value={row.id}>
                            {row.supplierBillNumber} ·{' '}
                            {formatInr(row.totalAmount)}
                          </SelectItem>
                        ))}
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
            {choices.length > 0 ? (
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Item</span>
                <Select
                  onValueChange={(value) => {
                    setItemId(value)
                    setQuantity('1')
                  }}
                  value={returningLine?.itemId ?? ''}
                >
                  <SelectTrigger aria-label="Item" className="w-full">
                    <SelectValue placeholder="Select item" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {choices.map(({ line, billed }) => (
                        <SelectItem key={line.itemId} value={line.itemId}>
                          {line.description} · {billed} {line.unit}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            ) : null}
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex flex-col gap-1.5">
                <Label className="text-sm" htmlFor="ret-qty">
                  Return qty
                </Label>
                {isHandsetLine ? (
                  <Button
                    id="ret-qty"
                    onClick={() => setPickerOpen(true)}
                    type="button"
                    variant="outline"
                  >
                    {imeis.length} handsets chosen
                  </Button>
                ) : (
                  <Input
                    id="ret-qty"
                    onChange={(event) => setQuantity(event.target.value)}
                    required
                    value={quantity}
                  />
                )}
              </div>
              <div className="flex flex-col gap-1.5">
                <Label className="text-sm" htmlFor="ret-date">
                  Return date
                </Label>
                <DatePicker
                  id="ret-date"
                  onChange={setReturnDate}
                  required
                  value={returnDate}
                />
              </div>
            </div>
            {message ? (
              <p className="text-sm text-muted-foreground">{message}</p>
            ) : null}
            <Button
              disabled={
                postSalesReturn.isPending || postPurchaseReturn.isPending
              }
              type="submit"
            >
              Post return
            </Button>
          </form>
          {pickerOpen && returningLine ? (
            <HandsetDialog
              available={returnable}
              itemName={returningLine.description}
              onClose={() => setPickerOpen(false)}
              onSave={(next) =>
                setPicked({
                  documentId,
                  itemId: returningLine.itemId,
                  imeis: next,
                })
              }
              value={imeis}
            />
          ) : null}
        </CardContent>
      </Card>
    </WorkspacePage>
  )
}
