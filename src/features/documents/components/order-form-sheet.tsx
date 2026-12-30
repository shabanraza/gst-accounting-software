import Decimal from 'decimal.js'
import * as React from 'react'
import { PlusIcon, Trash2Icon } from 'lucide-react'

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
import { useLeaveGuard } from '#/components/use-leave-guard.tsx'
import { MasterLookup } from '#/features/app-shell/components/master-lookup.tsx'
import {
  hasOrderErrors,
  lineAmount,
  orderTotal,
  validateOrder,
} from '#/features/documents/order-draft.ts'
import type { OrderLineDraft } from '#/features/documents/order-draft.ts'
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

export type OrderFormValues = {
  partyId: string
  number: string
  date: string
  narration: string
  lines: Array<{ item: ItemRecord; quantity: string; rate: string }>
}

/** Order lines have no discount column, so the rate is what is charged. */
function orderRate(item: ItemRecord, quantity: string) {
  const { rate, discountPercent } = resolveSalePrice(item, quantity, {
    taxMode: 'exclusive',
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
})

/**
 * The form for papers that post nothing: quotations, sale orders, challans and
 * purchase orders. Mounted only while open, so it starts blank each time.
 */
export function OrderFormSheet({
  title,
  partyKind,
  saving,
  onSave,
  onClose,
}: {
  title: string
  partyKind: 'customer' | 'supplier'
  saving: boolean
  /** Resolves to true once saved; anything typed stays on false. */
  onSave: (values: OrderFormValues) => Promise<boolean>
  onClose: () => void
}) {
  const parties = usePartiesList().data.filter(
    (party) => party.partyType === partyKind || party.partyType === 'both',
  )
  const items = useItemsList().data
  const formRef = React.useRef<HTMLFormElement>(null)
  const [partyId, setPartyId] = React.useState('')
  const [number, setNumber] = React.useState('')
  const [date, setDate] = React.useState(() => localCalendarDate())
  const [narration, setNarration] = React.useState('')
  const [lines, setLines] = React.useState(() => [emptyLine()])
  const [tried, setTried] = React.useState(false)
  const [partyCreateOpen, setPartyCreateOpen] = React.useState(false)
  const [itemCreateKey, setItemCreateKey] = React.useState<string | null>(null)
  const dirty =
    Boolean(partyId || number || narration) || lines.some((line) => line.itemId)
  const guard = useLeaveGuard(dirty)
  const errors = tried ? validateOrder({ partyId, lines }, partyKind) : null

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
      line.rate === orderRate(item, line.quantity)
    updateLine(line.key, {
      quantity,
      ...(followsItem ? { rate: orderRate(item, quantity) } : {}),
    })
  }

  function pickItem(key: string, item: ItemRecord) {
    const quantity = lines.find((line) => line.key === key)?.quantity ?? '1'
    updateLine(key, {
      itemId: item.id,
      rate:
        partyKind === 'customer'
          ? orderRate(item, quantity)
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
    if (hasOrderErrors(validateOrder({ partyId, lines }, partyKind))) {
      focusFirstInvalid(formRef.current)
      return
    }
    await onSave({
      partyId,
      number: number.trim(),
      date,
      narration: narration.trim(),
      lines: lines.flatMap((line) => {
        const item = items.find((entry) => entry.id === line.itemId)
        return item
          ? [{ item, quantity: line.quantity.trim(), rate: line.rate.trim() }]
          : []
      }),
    })
  }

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
            <div className="grid gap-4 sm:grid-cols-2">
              <FormField
                className="sm:col-span-2"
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
                    onValueChange={setPartyId}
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
            </div>

            <div className="flex flex-col gap-2" data-ui="data">
              <div className="hidden grid-cols-[minmax(0,1fr)_5rem_7rem_7rem_2rem] gap-2 border-b pb-2 text-xs font-medium text-muted-foreground sm:grid">
                <span>Item</span>
                <span className="text-right">Qty</span>
                <span className="text-right">Rate</span>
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
                    <div className="grid grid-cols-[1fr_1fr_1fr_2rem] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_5rem_7rem_7rem_2rem]">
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
                      <span className="text-right text-sm tabular-nums">
                        {formatInr(lineAmount(line).toFixed(2))}
                      </span>
                    </div>
                    {item ? (
                      <span className="text-xs text-muted-foreground">
                        {item.baseUnit}
                      </span>
                    ) : null}
                    <FieldError id={errorId}>
                      {lineErrors?.item ??
                        lineErrors?.quantity ??
                        lineErrors?.rate}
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
              <span className="text-xs text-muted-foreground">Total</span>
              <span className="text-lg font-semibold tabular-nums">
                {formatInr(orderTotal(lines))}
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
        onCreated={(party) => setPartyId(party.id)}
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
