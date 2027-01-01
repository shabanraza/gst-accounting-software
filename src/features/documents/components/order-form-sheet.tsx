import Decimal from 'decimal.js'
import * as React from 'react'
import { PlusIcon, Trash2Icon } from 'lucide-react'

import {
  FieldError,
  FormField,
  focusFirstInvalid,
} from '#/components/form-field.tsx'
import { isExportSupply } from '#/features/gst/export-supply.ts'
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
import { useLeaveGuard } from '#/components/use-leave-guard.tsx'
import { MasterLookup } from '#/features/app-shell/components/master-lookup.tsx'
import {
  hasOrderErrors,
  validateOrder,
} from '#/features/documents/order-draft.ts'
import type { OrderLineDraft } from '#/features/documents/order-draft.ts'
import { orderAmounts } from '#/features/documents/order-amounts.ts'
import { orderDueLabel } from '#/features/documents/order-print-service.ts'
import type { OrderPaperType } from '#/features/documents/order-print-service.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { CreateItemDialog } from '#/features/inventory/components/create-item-dialog.tsx'
import type { ItemRecord } from '#/features/inventory/item-service.ts'
import { resolveSalePrice } from '#/features/inventory/sale-price.ts'
import {
  useItemsList,
  usePartiesList,
} from '#/features/masters/use-master-data.ts'
import { CreatePartyDialog } from '#/features/parties/components/create-party-dialog.tsx'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

export type OrderFormValues = {
  partyId: string
  number: string
  date: string
  dueDate: string
  narration: string
  lines: Array<{
    item: ItemRecord
    quantity: string
    rate: string
    discountPercent: string
    gstRate: string
    note: string
  }>
}

/** Order lines have no discount column, so the rate is what is charged. */
function orderRate(item: ItemRecord, quantity: string, wholesale: boolean) {
  const { rate, discountPercent } = resolveSalePrice(item, quantity, {
    taxMode: 'exclusive',
    wholesale,
  })
  return new Decimal(rate || '0')
    .mul(new Decimal(100).minus(discountPercent))
    .div(100)
    .toFixed(2)
}

const emptyLine = (): OrderLineDraft => ({
  key: crypto.randomUUID(),
  itemId: '',
  quantity: '1',
  rate: '',
  discountPercent: '',
  note: '',
})

/**
 * The form for papers that post nothing: quotations, sale orders, challans and
 * purchase orders. Mounted only while open, so it starts blank each time.
 */
export function OrderFormSheet({
  title,
  type,
  saving,
  onSave,
  onClose,
}: {
  title: string
  type: OrderPaperType
  saving: boolean
  /** Resolves to true once saved; anything typed stays on false. */
  onSave: (values: OrderFormValues) => Promise<boolean>
  onClose: () => void
}) {
  const partyKind = type === 'purchase_order' ? 'supplier' : 'customer'
  const buying = partyKind === 'supplier'
  const { company } = useWorkspace()
  const parties = usePartiesList().data.filter(
    (party) => party.partyType === partyKind || party.partyType === 'both',
  )
  const items = useItemsList().data
  const formRef = React.useRef<HTMLFormElement>(null)
  const [partyId, setPartyId] = React.useState('')
  const [number, setNumber] = React.useState('')
  const [date, setDate] = React.useState(() => localCalendarDate())
  const [dueDate, setDueDate] = React.useState('')
  const [notedKeys, setNotedKeys] = React.useState<Array<string>>([])
  const [narration, setNarration] = React.useState('')
  const [lines, setLines] = React.useState(() => [emptyLine()])
  const [tried, setTried] = React.useState(false)
  const [partyCreateOpen, setPartyCreateOpen] = React.useState(false)
  const [itemCreateKey, setItemCreateKey] = React.useState<string | null>(null)
  const dirty =
    Boolean(partyId || number || narration || dueDate) ||
    lines.some((line) => line.itemId)
  const guard = useLeaveGuard(dirty)
  const draft = { partyId, lines, date, dueDate }
  const errors = tried ? validateOrder(draft, partyKind) : null
  const party = parties.find((entry) => entry.id === partyId)
  const wholesale = Boolean(party?.wholesalePrice)
  // The same rule as a bill: no GSTIN of ours, or an export, means no GST.
  const chargesGst =
    buying ||
    (Boolean(company?.gstin?.trim()) && !isExportSupply(party?.stateCode))
  const gstRateOf = (itemId: string) =>
    chargesGst
      ? (items.find((entry) => entry.id === itemId)?.gstRate ?? '0')
      : '0'
  const amounts = orderAmounts(
    lines.map((line) => ({
      ...line,
      rate: line.itemId ? line.rate : '0',
      gstRate: gstRateOf(line.itemId),
    })),
  )

  function updateLine(key: string, patch: Partial<OrderLineDraft>) {
    setLines((current) =>
      current.map((line) => (line.key === key ? { ...line, ...patch } : line)),
    )
  }

  /** A rate not typed by hand follows the quantity. */
  function changeQuantity(line: OrderLineDraft, quantity: string) {
    const item = items.find((entry) => entry.id === line.itemId)
    const followsItem =
      partyKind === 'customer' &&
      item &&
      line.rate === orderRate(item, line.quantity, wholesale)
    updateLine(line.key, {
      quantity,
      ...(followsItem ? { rate: orderRate(item, quantity, wholesale) } : {}),
    })
  }

  /** Lines still at the item's own price follow the customer chosen. */
  function selectParty(nextPartyId: string, nextWholesale?: boolean) {
    const toWholesale =
      nextWholesale ??
      Boolean(parties.find((entry) => entry.id === nextPartyId)?.wholesalePrice)
    setPartyId(nextPartyId)
    if (buying || toWholesale === wholesale) return
    setLines((current) =>
      current.map((line) => {
        const item = items.find((entry) => entry.id === line.itemId)
        return item && line.rate === orderRate(item, line.quantity, wholesale)
          ? { ...line, rate: orderRate(item, line.quantity, toWholesale) }
          : line
      }),
    )
  }

  function pickItem(key: string, item: ItemRecord) {
    const quantity = lines.find((line) => line.key === key)?.quantity ?? '1'
    updateLine(key, {
      itemId: item.id,
      rate:
        partyKind === 'customer'
          ? orderRate(item, quantity, wholesale)
          : item.purchaseRate,
    })
    requestAnimationFrame(() =>
      formRef.current
        ?.querySelector<HTMLInputElement>(`[data-quantity="${key}"]`)
        ?.select(),
    )
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (saving) return
    setTried(true)
    if (hasOrderErrors(validateOrder(draft, partyKind))) {
      focusFirstInvalid(formRef.current)
      return
    }
    await onSave({
      partyId,
      number: number.trim(),
      date,
      dueDate,
      narration: narration.trim(),
      lines: lines.flatMap((line) => {
        const item = items.find((entry) => entry.id === line.itemId)
        return item
          ? [
              {
                item,
                quantity: line.quantity.trim(),
                rate: line.rate.trim(),
                discountPercent: line.discountPercent.trim() || '0',
                gstRate: gstRateOf(item.id),
                note: line.note.trim(),
              },
            ]
          : []
      }),
    })
  }

  const columns = buying
    ? 'sm:grid-cols-[minmax(0,1fr)_5rem_7rem_7rem_2rem]'
    : 'sm:grid-cols-[minmax(0,1fr)_4rem_6rem_4rem_7rem_2rem]'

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
            id="order-form"
            noValidate
            onSubmit={(event) => void handleSubmit(event)}
            ref={formRef}
          >
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3">
              <FormField
                className="col-span-2 sm:col-span-3"
                error={errors?.party}
                label={partyKind === 'customer' ? 'Customer' : 'Supplier'}
                required
              >
                {(control) => (
                  <MasterLookup
                    {...control}
                    createAction={{
                      label: `Add new ${partyKind}…`,
                      onSelect: () => setPartyCreateOpen(true),
                    }}
                    emptyText="No matches."
                    onValueChange={selectParty}
                    options={parties.map((party) => ({
                      value: party.id,
                      label: party.name,
                      keywords: party.gstin ?? '',
                      description: party.gstin ?? undefined,
                    }))}
                    placeholder={`Select ${partyKind}`}
                    title={`Select ${partyKind}`}
                    value={partyId}
                  />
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
              <FormField error={errors?.dueDate} label={orderDueLabel(type)}>
                {(control) => (
                  <DatePicker
                    formatValue={formatMediumDate}
                    id={control.id}
                    onChange={setDueDate}
                    value={dueDate}
                  />
                )}
              </FormField>
              <FormField className="col-span-2 sm:col-span-1" label="Number">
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
            </div>

            <div className="flex flex-col gap-2" data-ui="data">
              <div
                className={cn(
                  'hidden gap-2 border-b pb-2 text-xs font-medium text-muted-foreground sm:grid',
                  columns,
                )}
              >
                <span>Item</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Rate</span>
                {buying ? null : <span className="text-right">Disc %</span>}
                <span className="text-right">Amount</span>
                <span />
              </div>
              {lines.map((line, index) => {
                const lineErrors = errors?.lines[line.key]
                const item = items.find((entry) => entry.id === line.itemId)
                const errorId = `order-line-${line.key}`
                const describe = (message?: string) => ({
                  'aria-invalid': message ? (true as const) : undefined,
                  'aria-describedby': message ? errorId : undefined,
                })
                return (
                  <div
                    className="flex flex-col gap-1 border-b pb-2 last:border-0"
                    key={line.key}
                  >
                    <div
                      className={cn(
                        'grid grid-cols-[1fr_1fr_1fr_2rem] items-center gap-2',
                        columns,
                      )}
                    >
                      <MasterLookup
                        {...describe(lineErrors?.item)}
                        aria-label={`Item ${index + 1}`}
                        className="col-span-3 sm:col-span-1"
                        createAction={{
                          label: 'Add new item…',
                          onSelect: () => setItemCreateKey(line.key),
                        }}
                        onPicked={() =>
                          formRef.current
                            ?.querySelector<HTMLInputElement>(
                              `[data-quantity="${line.key}"]`,
                            )
                            ?.focus()
                        }
                        onValueChange={(id) => {
                          const picked = items.find((entry) => entry.id === id)
                          if (picked) pickItem(line.key, picked)
                        }}
                        options={items
                          .filter(
                            (entry) =>
                              entry.isActive !== false ||
                              entry.id === line.itemId,
                          )
                          .map((entry) => ({
                            value: entry.id,
                            label: entry.name,
                            keywords: `${entry.hsnCode} ${entry.barcode ?? ''}`,
                          }))}
                        placeholder="Select item"
                        title="Select item"
                        value={line.itemId}
                      />
                      <Button
                        aria-label={`Remove item ${index + 1}`}
                        className="sm:order-last"
                        disabled={lines.length === 1}
                        onClick={() =>
                          setLines((current) =>
                            current.filter((entry) => entry.key !== line.key),
                          )
                        }
                        size="icon"
                        type="button"
                        variant="ghost"
                      >
                        <Trash2Icon />
                      </Button>
                      <Input
                        {...describe(lineErrors?.quantity)}
                        aria-label={`Quantity ${index + 1}`}
                        className="text-right tabular-nums"
                        data-quantity={line.key}
                        inputMode="decimal"
                        onChange={(event) =>
                          changeQuantity(line, event.target.value)
                        }
                        value={line.quantity}
                      />
                      <Input
                        {...describe(lineErrors?.rate)}
                        aria-label={`Rate ${index + 1}`}
                        className="text-right tabular-nums"
                        inputMode="decimal"
                        onChange={(event) =>
                          updateLine(line.key, { rate: event.target.value })
                        }
                        placeholder="0.00"
                        value={line.rate}
                      />
                      {buying ? null : (
                        <Input
                          {...describe(lineErrors?.discountPercent)}
                          aria-label={`Discount % ${index + 1}`}
                          className="text-right tabular-nums"
                          inputMode="decimal"
                          onChange={(event) =>
                            updateLine(line.key, {
                              discountPercent: event.target.value,
                            })
                          }
                          placeholder="0"
                          value={line.discountPercent}
                        />
                      )}
                      <span
                        className={cn(
                          'text-right text-sm tabular-nums',
                          !buying && 'col-span-3 sm:col-span-1',
                        )}
                      >
                        {formatInr(amounts.lines[index].taxableAmount)}
                      </span>
                    </div>
                    {item ? (
                      <div className="flex flex-wrap items-center gap-x-3 text-xs text-muted-foreground">
                        <span>{item.baseUnit}</span>
                        {chargesGst ? (
                          <span className="tabular-nums">
                            GST {Number(item.gstRate)}%
                          </span>
                        ) : null}
                        {line.note || notedKeys.includes(line.key) ? (
                          <Input
                            aria-label={`Description ${index + 1}`}
                            className="min-w-40 flex-1"
                            maxLength={500}
                            onChange={(event) =>
                              updateLine(line.key, { note: event.target.value })
                            }
                            placeholder="Description"
                            value={line.note}
                          />
                        ) : (
                          <Button
                            className="h-auto px-0"
                            onClick={() =>
                              setNotedKeys((keys) => [...keys, line.key])
                            }
                            size="xs"
                            type="button"
                            variant="link"
                          >
                            Description
                          </Button>
                        )}
                      </div>
                    ) : null}
                    <FieldError id={errorId}>
                      {lineErrors?.item ??
                        lineErrors?.quantity ??
                        lineErrors?.rate ??
                        lineErrors?.discountPercent}
                    </FieldError>
                  </div>
                )
              })}
              <Button
                className="self-start"
                onClick={() => setLines((current) => [...current, emptyLine()])}
                type="button"
                variant="outline"
              >
                <PlusIcon data-icon="inline-start" />
                Add item
              </Button>
            </div>

            <FormField label="Note">
              {(control) => (
                <Input
                  {...control}
                  maxLength={500}
                  onChange={(event) => setNarration(event.target.value)}
                  value={narration}
                />
              )}
            </FormField>
          </form>
          <SheetFooter className="flex-row items-center justify-between gap-3 border-t px-4 py-3 sm:px-6">
            <span className="flex flex-col">
              <span className="text-xs text-muted-foreground tabular-nums">
                {Number(amounts.gstAmount)
                  ? `Includes GST ${formatInr(amounts.gstAmount)}`
                  : 'Total'}
              </span>
              <span className="text-lg font-semibold tabular-nums">
                {formatInr(amounts.totalAmount)}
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
                form="order-form"
                size="lg"
                type="submit"
              >
                {saving ? 'Saving…' : 'Save'}
              </Button>
            </span>
          </SheetFooter>
        </SheetContent>
      </Sheet>
      <CreatePartyDialog
        defaultPartyType={partyKind}
        onCreated={(party) =>
          selectParty(party.id, Boolean(party.wholesalePrice))
        }
        onOpenChange={setPartyCreateOpen}
        open={partyCreateOpen}
      />
      <CreateItemDialog
        onCreated={(item) => {
          if (itemCreateKey) pickItem(itemCreateKey, item)
        }}
        onOpenChange={(open) => {
          if (!open) setItemCreateKey(null)
        }}
        open={itemCreateKey !== null}
      />
      {guard.dialog}
    </>
  )
}
