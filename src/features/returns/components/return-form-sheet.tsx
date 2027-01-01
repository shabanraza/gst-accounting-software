import * as React from 'react'
import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import Decimal from 'decimal.js'
import { toast } from 'sonner'

import {
  FieldError,
  FormField,
  focusFirstInvalid,
} from '#/components/form-field.tsx'
import { Button } from '#/components/ui/button.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import { Input } from '#/components/ui/input.tsx'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import { useLeaveGuard } from '#/components/use-leave-guard.tsx'
import { resolveStateCode } from '#/features/accounting/voucher-math.ts'
import { MasterLookup } from '#/features/app-shell/components/master-lookup.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useRefreshVouchers } from '#/features/documents/components/use-refresh-vouchers.ts'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import { namesEveryHandset } from '#/features/inventory/item-unit-service.ts'
import type { ImeiPair } from '#/features/inventory/item-unit-service.ts'
import { priceReturnLine } from '#/features/returns/credit-debit-note-service.ts'
import { validateReturnLines } from '#/features/returns/return-draft.ts'
import {
  returnKey,
  returnableItems,
} from '#/features/returns/returnable-items.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

export type ReturnMode = 'sales' | 'purchase'

/** Goods coming back from a customer or going back to a supplier. */
export function ReturnFormSheet({
  mode,
  documentId: initialDocumentId = '',
  onClose,
}: {
  mode: ReturnMode
  documentId?: string
  onClose: () => void
}) {
  const trpc = useTRPC()
  const refresh = useRefreshVouchers()
  const { companyId, company, ledgerBySystemKey, isReady } = useWorkspace()
  const formRef = React.useRef<HTMLFormElement>(null)
  const isSale = mode === 'sales'
  const [documentId, setDocumentId] = React.useState(initialDocumentId)
  const [quantities, setQuantities] = React.useState<
    Partial<Record<string, string>>
  >({})
  const [handsets, setHandsets] = React.useState<
    Partial<Record<string, Array<ImeiPair>>>
  >({})
  const [pickerItemId, setPickerItemId] = React.useState<string | null>(null)
  const [returnDate, setReturnDate] = React.useState(() => localCalendarDate())
  const [reason, setReason] = React.useState('')
  const [tried, setTried] = React.useState(false)

  const list = companyId && isReady ? { companyId } : skipToken
  const salesQuery = useQuery(
    trpc.sales.list.queryOptions(isSale ? list : skipToken),
  )
  const purchasesQuery = useQuery(
    trpc.purchases.list.queryOptions(isSale ? skipToken : list),
  )
  const partiesQuery = useQuery(trpc.parties.list.queryOptions(list))
  const itemsQuery = useQuery(trpc.inventory.listItems.queryOptions(list))
  const byId =
    companyId && documentId ? { companyId, id: documentId } : skipToken
  const saleQuery = useQuery(
    trpc.sales.getById.queryOptions(isSale ? byId : skipToken),
  )
  const billQuery = useQuery(
    trpc.purchases.getById.queryOptions(isSale ? skipToken : byId),
  )
  const sale = saleQuery.data
  const bill = billQuery.data
  const document = isSale ? sale : bill
  const documentQuery = isSale ? saleQuery : billQuery

  const party = (id: string | undefined) =>
    partiesQuery.data?.find((entry) => entry.id === id)
  const documentParty = party(isSale ? sale?.customerId : bill?.supplierId)
  const documents = isSale
    ? (salesQuery.data ?? []).map((row) => ({
        id: row.id,
        status: row.status,
        number: row.invoiceNumber,
        date: row.invoiceDate,
        partyId: row.customerId,
        totalAmount: row.totalAmount,
      }))
    : (purchasesQuery.data ?? []).map((row) => ({
        id: row.id,
        status: row.status,
        number: row.supplierBillNumber,
        date: row.billDate,
        partyId: row.supplierId,
        totalAmount: row.totalAmount,
      }))

  const rows = returnableItems<{
    itemId: string
    quantity: string
    description: string
    unit: string
    unitFactor?: string
    rate: string
    gstRate: string
    imeis?: Array<ImeiPair> | null
    batchNo?: string
  }>(document?.lines).map(({ line, billed }) => ({
    line,
    billed,
    itemId: line.itemId,
    key: returnKey(line),
    // A sale from before tracking has no handsets to name; a bill from before
    // tracking still has to say which numbered handset goes back.
    byHandset:
      Boolean(line.imeis?.length) ||
      (!isSale &&
        Boolean(
          itemsQuery.data?.some(
            (item) => item.id === line.itemId && item.tracksImei,
          ),
        )),
  }))
  const handsetsQuery = useQuery(
    trpc.inventory.listHandsets.queryOptions(
      companyId && rows.some((row) => row.byHandset)
        ? { companyId }
        : skipToken,
    ),
  )
  const pickerRow = rows.find((row) => row.itemId === pickerItemId)
  const available = (handsetsQuery.data ?? []).filter(
    (unit) =>
      unit.itemId === pickerItemId &&
      (isSale
        ? unit.status === 'sold' && unit.salesInvoiceId === documentId
        : unit.status === 'in_stock' &&
          (unit.purchaseBillId === documentId ||
            (pickerRow !== undefined &&
              !namesEveryHandset(pickerRow.line) &&
              !unit.purchaseBillId))),
  )

  const typed = Object.fromEntries(
    rows.map((row) => [
      row.key,
      row.byHandset
        ? String(handsets[row.itemId]?.length ?? 0)
        : quantities[row.key],
    ]),
  )
  const { returning, errors } = validateReturnLines(
    rows.map((row) => ({ itemId: row.key, billed: row.billed })),
    typed,
  )
  const lineErrors = tried ? errors : {}
  const companyStateCode = resolveStateCode(company?.stateCode)
  const partyStateCode = resolveStateCode(
    documentParty?.stateCode,
    companyStateCode,
  )
  const lines = returning.flatMap(({ itemId: key, quantity }) => {
    const row = rows.find((entry) => entry.key === key)
    if (!row) return []
    const { itemId } = row
    const { description, unit, rate, gstRate } = row.line
    return [
      {
        itemId,
        description,
        quantity,
        unit,
        rate,
        gstRate,
        imeis: row.byHandset ? handsets[itemId] : undefined,
        batchNo: row.line.batchNo ?? '',
      },
    ]
  })
  const amount = (line: {
    itemId: string
    batchNo?: string
    quantity: string
  }) => {
    const row = rows.find((entry) => entry.key === returnKey(line))
    return row && document && companyStateCode && partyStateCode
      ? new Decimal(
          priceReturnLine(
            document,
            { ...row.line, quantity: line.quantity },
            { companyStateCode, partyStateCode },
          ).totalAmount,
        )
      : new Decimal(0)
  }
  const total = returning.reduce(
    (sum, line) => sum.plus(amount(line)),
    new Decimal(0),
  )

  const guard = useLeaveGuard(returning.length > 0 || reason !== '')
  const saleReturn = useMutation(trpc.returns.postSalesReturn.mutationOptions())
  const purchaseReturn = useMutation(
    trpc.returns.postPurchaseReturn.mutationOptions(),
  )
  const saving = saleReturn.isPending || purchaseReturn.isPending

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (saving || !companyId) return
    setTried(true)
    if (!document || Object.keys(errors).length > 0) {
      focusFirstInvalid(formRef.current)
      return
    }
    const ledger = ledgerBySystemKey
    if (!companyStateCode || !partyStateCode) {
      toast.error('Add your state in business settings first.')
      return
    }
    try {
      let noteNumber: string
      if (sale) {
        if (
          !ledger.sales ||
          !ledger.output_gst ||
          !ledger.customer_receivable
        ) {
          toast.error('Set up default accounts in Chart of accounts first.')
          return
        }
        const saved = await saleReturn.mutateAsync({
          companyId,
          companyStateCode,
          customerId: sale.customerId,
          customerStateCode: partyStateCode,
          salesInvoiceId: sale.id,
          returnDate,
          reason,
          salesAccountId: ledger.sales,
          outputGstAccountId: ledger.output_gst,
          receivableAccountId: ledger.customer_receivable,
          stockAccountId: ledger.stock_in_hand,
          cogsAccountId: ledger.cogs,
          lines,
        })
        noteNumber = saved.noteNumber
      } else if (bill) {
        if (!ledger.purchase || !ledger.input_gst || !ledger.supplier_payable) {
          toast.error('Set up default accounts in Chart of accounts first.')
          return
        }
        const saved = await purchaseReturn.mutateAsync({
          companyId,
          companyStateCode,
          supplierId: bill.supplierId,
          supplierStateCode: partyStateCode,
          purchaseBillId: bill.id,
          returnDate,
          reason,
          purchaseAccountId: ledger.purchase,
          inputGstAccountId: ledger.input_gst,
          payableAccountId: ledger.supplier_payable,
          stockAccountId: ledger.stock_in_hand,
          lines,
        })
        noteNumber = saved.noteNumber
      } else {
        return
      }
      await refresh()
      toast.success(`Return ${noteNumber} saved`)
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save the return')
    }
  }

  const title = isSale ? 'New sale return' : 'New purchase return'

  return (
    <>
      <Sheet
        onOpenChange={(open) => {
          if (!open) guard.confirmLeave(onClose)
        }}
        open
      >
        <SheetContent className="w-full gap-0 overflow-hidden p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
          <SheetHeader className="border-b px-4 py-4 sm:px-6">
            <SheetTitle className="text-base">{title}</SheetTitle>
            <SheetDescription className="sr-only">{title}</SheetDescription>
          </SheetHeader>
          <form
            className="flex min-h-0 flex-1 flex-col gap-6 overflow-y-auto px-4 py-5 sm:px-6"
            id="return-form"
            noValidate
            onSubmit={(event) => void handleSubmit(event)}
            ref={formRef}
          >
            <div className="grid gap-4 sm:grid-cols-[minmax(0,1fr)_11rem]">
              <FormField
                error={
                  tried && !documentId
                    ? isSale
                      ? 'Select the sale.'
                      : 'Select the purchase bill.'
                    : undefined
                }
                label={isSale ? 'Sale invoice' : 'Purchase bill'}
                required
              >
                {(control) => (
                  <MasterLookup
                    {...control}
                    emptyText="No matches."
                    onValueChange={(id) => {
                      setDocumentId(id)
                      setQuantities({})
                      setHandsets({})
                      setTried(false)
                    }}
                    options={documents
                      .filter((row) => row.status !== 'cancelled')
                      .map((row) => ({
                        value: row.id,
                        label: `${row.number} · ${party(row.partyId)?.name ?? ''}`,
                        description: `${formatMediumDate(row.date)} · ${formatInr(row.totalAmount)}`,
                      }))}
                    placeholder={isSale ? 'Select sale' : 'Select bill'}
                    title={isSale ? 'Select sale' : 'Select bill'}
                    value={documentId}
                  />
                )}
              </FormField>
              <FormField label="Return date">
                {(control) => (
                  <DatePicker
                    formatValue={formatMediumDate}
                    id={control.id}
                    onChange={setReturnDate}
                    value={returnDate}
                  />
                )}
              </FormField>
            </div>

            {documentId && documentQuery.isLoading ? (
              <Skeleton className="h-24 w-full" />
            ) : null}
            {documentQuery.isError ? (
              <div className="flex items-center gap-3 text-sm">
                Could not load the bill.
                <Button
                  onClick={() => void documentQuery.refetch()}
                  type="button"
                  variant="outline"
                >
                  Try again
                </Button>
              </div>
            ) : null}
            {rows.length > 0 ? (
              <ul className="flex flex-col" data-ui="data">
                {rows.map(({ itemId, key, line, billed, byHandset }) => {
                  const error = lineErrors[key]
                  const errorId = `return-${key}-error`
                  const invalid = {
                    'aria-invalid': error ? (true as const) : undefined,
                    'aria-describedby': error ? errorId : undefined,
                  }
                  const entry = returning.find((row) => row.itemId === key)
                  return (
                    <li
                      className="flex flex-col gap-1 border-b py-2.5"
                      key={key}
                    >
                      <div className="flex items-center gap-3">
                        <div className="flex min-w-0 flex-1 flex-col">
                          <span className="truncate text-sm font-medium">
                            {line.description}
                          </span>
                          <span className="text-xs text-muted-foreground tabular-nums">
                            {billed} {line.unit} × {formatInr(line.rate)}
                            {line.batchNo ? ` · Batch ${line.batchNo}` : ''}
                          </span>
                        </div>
                        <span className="text-sm tabular-nums">
                          {entry
                            ? formatInr(
                                amount({
                                  itemId,
                                  batchNo: line.batchNo,
                                  quantity: entry.quantity,
                                }).toFixed(2),
                              )
                            : null}
                        </span>
                        {byHandset ? (
                          <Button
                            {...invalid}
                            onClick={() => setPickerItemId(itemId)}
                            type="button"
                            variant="outline"
                          >
                            {handsets[itemId]?.length
                              ? `${typed[key]} chosen`
                              : 'Choose IMEI'}
                          </Button>
                        ) : (
                          <Input
                            {...invalid}
                            aria-label={`Return quantity, ${line.description}`}
                            className="w-20 text-right tabular-nums"
                            inputMode="decimal"
                            onChange={(event) =>
                              setQuantities((current) => ({
                                ...current,
                                [key]: event.target.value,
                              }))
                            }
                            placeholder="0"
                            value={quantities[key] ?? ''}
                          />
                        )}
                      </div>
                      <FieldError id={errorId}>{error}</FieldError>
                    </li>
                  )
                })}
              </ul>
            ) : null}
            {rows.length > 0 ? (
              <FormField label="Reason">
                {(control) => (
                  <Input
                    {...control}
                    maxLength={200}
                    onChange={(event) => setReason(event.target.value)}
                    placeholder="Damaged, wrong item"
                    value={reason}
                  />
                )}
              </FormField>
            ) : null}
          </form>
          <SheetFooter className="flex-row items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
            <span className="flex flex-col">
              <span className="text-xs text-muted-foreground">
                Return amount
              </span>
              <span className="text-lg font-semibold tabular-nums">
                {formatInr(total.toFixed(2))}
              </span>
            </span>
            <span className="flex gap-2">
              <Button
                onClick={() => guard.confirmLeave(onClose)}
                size="lg"
                type="button"
                variant="outline"
              >
                Close
              </Button>
              <Button
                disabled={saving}
                form="return-form"
                size="lg"
                type="submit"
              >
                {saving ? 'Saving…' : 'Save return'}
              </Button>
            </span>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      {pickerRow ? (
        <HandsetDialog
          available={available}
          itemName={pickerRow.line.description}
          onClose={() => setPickerItemId(null)}
          onSave={(next) =>
            setHandsets((current) => ({
              ...current,
              [pickerRow.itemId]: next,
            }))
          }
          value={handsets[pickerRow.itemId] ?? []}
        />
      ) : null}
      {guard.dialog}
    </>
  )
}
