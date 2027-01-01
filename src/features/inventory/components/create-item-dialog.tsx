import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import { Checkbox } from '#/components/ui/checkbox.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import { Textarea } from '#/components/ui/textarea.tsx'
import {
  formatGstRateLabel,
  gstRateOptions,
  unitOptions,
} from '#/features/app-shell/data/india-masters.ts'
import {
  getFormErrorMessage,
  toastActionError,
} from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  Field,
  FormDialog,
  MoneyField,
  OptionSelect,
  TextField,
  errorProps,
  useFormProblems,
} from '#/features/banking/components/cash-bank-form.tsx'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import { ItemPhotoField } from '#/features/inventory/components/item-photo.tsx'
import {
  itemFormProblems,
  itemFormToInput,
  itemToForm,
  newItemForm,
} from '#/features/inventory/item-form.ts'
import { listItemGroups } from '#/features/inventory/item-groups.ts'
import { ChoiceToggle } from '#/features/masters/components/choice-toggle.tsx'
import { FormSection } from '#/features/masters/components/form-section.tsx'
import { GroupField } from '#/features/masters/components/group-field.tsx'
import { useItemsList } from '#/features/masters/use-master-data.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'

import type { ItemPhotoDraft } from '#/features/inventory/components/item-photo.tsx'
import type { ItemFormValues } from '#/features/inventory/item-form.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'
import type { ImeiPair } from '#/features/inventory/item-unit-service.ts'

type CreateItemDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called with the saved item; the form then closes. */
  onCreated?: (item: ItemRecord) => void
  /** Edits this item instead of creating a new one. */
  item?: ItemRecord | null
}

type Section = 'selling' | 'stock' | 'more'

/** Which folded section holds a field, so a problem there opens it. */
const sectionOf: Partial<Record<string, Section>> = {
  'item-mrp': 'selling',
  'item-discount': 'selling',
  'item-wholesale': 'selling',
  'item-wholesale-min': 'selling',
  'item-reorder': 'stock',
  'item-conv': 'stock',
  'item-barcode': 'more',
}

const kindOptions = [
  { value: 'product', label: 'Product' },
  { value: 'service', label: 'Service' },
] as const

const taxOptions = [
  { value: 'without', label: 'Without GST' },
  { value: 'with', label: 'With GST' },
] as const

const countFilled = (...values: Array<string>) =>
  values.filter((value) => value.trim()).length

export function CreateItemDialog(props: CreateItemDialogProps) {
  // A new form each time it opens, and after "Save & new".
  const [round, setRound] = React.useState(0)
  const itemsQuery = useItemsList()
  // A new item copies its group and unit from the last one, so wait for it.
  if (!props.open || itemsQuery.isLoading) return null
  return (
    <ItemForm
      key={`${props.item?.id ?? 'new'}-${round}`}
      {...props}
      items={itemsQuery.data}
      onSavedAndNew={() => setRound((current) => current + 1)}
    />
  )
}

function ItemForm({
  open,
  onOpenChange,
  onCreated,
  onSavedAndNew,
  item,
  items,
}: CreateItemDialogProps & {
  items: Array<ItemRecord>
  onSavedAndNew: () => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const {
    companyId,
    company,
    godowns,
    isReady,
    error: workspaceError,
  } = useWorkspace()
  const defaultGodown =
    (godowns.find((entry) => entry.isDefault) ?? godowns.at(0))?.name ?? ''

  const [initial] = React.useState(() =>
    item ? itemToForm(item) : newItemForm(items),
  )
  const [form, setForm] = React.useState(initial)
  const [openingDate, setOpeningDate] = React.useState(localCalendarDate())
  const [openingGodown, setOpeningGodown] = React.useState(defaultGodown)
  const [openingImeis, setOpeningImeis] = React.useState<Array<ImeiPair>>([])
  const [handsetsOpen, setHandsetsOpen] = React.useState(false)
  const [stockImeis, setStockImeis] = React.useState<
    Record<string, Array<ImeiPair> | undefined>
  >({})
  const [numberingGodown, setNumberingGodown] = React.useState<string | null>(
    null,
  )
  const [sections, setSections] = React.useState<Record<Section, boolean>>({
    selling: false,
    stock: false,
    more: false,
  })
  const [formError, setFormError] = React.useState<string | null>(null)
  const [photo, setPhoto] = React.useState<ItemPhotoDraft>()

  const set = (values: Partial<ItemFormValues>) =>
    setForm((current) => ({ ...current, ...values }))
  const toggleSection = (section: Section) => (next: boolean) =>
    setSections((current) => ({ ...current, [section]: next }))

  const createItem = useMutation(
    trpc.inventory.createItemWithOpening.mutationOptions(),
  )
  const updateItem = useMutation(trpc.inventory.updateItem.mutationOptions())
  const numberStock = useMutation(trpc.inventory.numberStock.mutationOptions())
  const setItemPhoto = useMutation(trpc.itemPhotos.set.mutationOptions())
  const removeItemPhoto = useMutation(trpc.itemPhotos.remove.mutationOptions())
  const pending =
    createItem.isPending ||
    updateItem.isPending ||
    numberStock.isPending ||
    setItemPhoto.isPending ||
    removeItemPhoto.isPending

  // Handsets already in stock that still need their numbers, by godown.
  const gapsQuery = useQuery(
    trpc.inventory.handsetGaps.queryOptions(
      item && companyId && isReady ? { companyId, itemId: item.id } : skipToken,
    ),
  )
  const gaps = gapsQuery.data ?? []
  const historyQuery = useQuery(
    trpc.inventory.itemStockHistory.queryOptions(
      item?.tracksInventory && companyId && isReady
        ? { companyId, itemId: item.id }
        : skipToken,
    ),
  )
  // Turning an item with stock into a service would lose the stock.
  const kindLocked = Boolean(
    item?.tracksInventory && historyQuery.data?.rows.length !== 0,
  )

  const needsHsn = Boolean(company?.gstin)
  const problems = itemFormProblems(form, {
    items,
    itemId: item?.id,
    needsHsn,
  })
  // A code saved before this check is left as it is.
  if (item && form.hsnCode === initial.hsnCode) problems['item-hsn'] = null
  const { error, validate } = useFormProblems(problems)
  const dirty =
    photo !== undefined ||
    JSON.stringify(form) !== JSON.stringify(initial) ||
    openingImeis.length > 0 ||
    Object.keys(stockImeis).length > 0

  const opening = Number(form.openingQuantity) > 0
  const codeLabel = form.isService ? 'SAC code' : 'HSN code'
  const units: Array<{ value: string; label: string }> = unitOptions.map(
    (unit) => ({
      value: unit.label,
      label: unit.label,
    }),
  )
  if (!units.some((unit) => unit.value === form.baseUnit)) {
    units.push({ value: form.baseUnit, label: form.baseUnit })
  }

  function changeGroup(itemGroup: string) {
    // A phone is counted in pieces, taxed at 18% and tracked by IMEI.
    if (itemGroup === 'Mobiles' && !item) {
      set({
        itemGroup,
        tracksImei: true,
        baseUnit: 'Nos',
        gstRate: '18.00',
      })
    } else {
      set({ itemGroup })
    }
  }

  function changeKind(kind: 'product' | 'service') {
    if (item) set({ isService: kind === 'service' })
    else if (kind === 'service')
      set({ isService: true, baseUnit: 'Job', itemGroup: 'Services' })
    else
      set({
        isService: false,
        baseUnit: initial.baseUnit,
        itemGroup: initial.itemGroup,
      })
  }

  function handsetProblem(tracksImei: boolean) {
    if (!tracksImei) return null
    if (!item) {
      return Number(form.openingQuantity || 0) === openingImeis.length
        ? null
        : 'Enter IMEI numbers for every handset in the opening stock.'
    }
    const wrong = gaps.some((gap) => {
      const entered = stockImeis[gap.godownName]?.length ?? 0
      // An item already tracked can be numbered a few at a time.
      return item.tracksImei ? entered > gap.missing : entered !== gap.missing
    })
    if (!wrong) return null
    return item.tracksImei
      ? 'There are more IMEI numbers than handsets in stock.'
      : 'Enter IMEI numbers for every handset in stock.'
  }

  async function submit(addAnother: boolean) {
    setFormError(null)
    if (!companyId) {
      setFormError(
        workspaceError ?? 'Workspace is still loading. Try again in a moment.',
      )
      return
    }
    if (!validate()) {
      const wrong = Object.entries(problems).filter(([, problem]) => problem)
      setSections((current) => {
        const next = { ...current }
        for (const [id] of wrong) {
          const section = sectionOf[id]
          if (section) next[section] = true
        }
        return next
      })
      // The field may be in a section that is only opening now.
      const first = wrong.at(0)?.[0]
      if (first) {
        setTimeout(() => document.getElementById(first)?.focus(), 0)
      }
      return
    }
    const details = { companyId, ...itemFormToInput(form) }
    const imeiProblem = handsetProblem(details.tracksImei)
    if (imeiProblem) {
      setFormError(imeiProblem)
      return
    }

    try {
      let created: ItemRecord | undefined
      if (item) {
        const numberNow =
          details.tracksImei &&
          gaps.length > 0 &&
          Object.keys(stockImeis).length > 0
        await updateItem.mutateAsync({
          ...details,
          itemId: item.id,
          // Numbering the stock is what switches tracking on.
          tracksImei: numberNow ? item.tracksImei : details.tracksImei,
        })
        if (numberNow) {
          await numberStock.mutateAsync({
            companyId,
            itemId: item.id,
            godowns: Object.entries(stockImeis).map(([godownName, imeis]) => ({
              godownName,
              imeis: imeis ?? [],
            })),
          })
        }
      } else {
        const result = await createItem.mutateAsync({
          ...details,
          openingQuantity:
            details.tracksInventory && opening
              ? form.openingQuantity.trim()
              : null,
          openingOccurredOn: openingDate,
          openingRate: form.openingRate.trim() || undefined,
          openingGodown,
          openingImeis: details.tracksImei ? openingImeis : undefined,
        })
        created = result.item
      }
      const savedId = item?.id ?? created?.id
      if (savedId) await savePhoto(savedId)
      await queryClient.invalidateQueries({
        queryKey: trpc.inventory.pathKey(),
      })
      toast.success(item ? 'Item updated.' : 'Item created.')
      if (created) onCreated?.(created)
      if (addAnother) onSavedAndNew()
      else onOpenChange(false)
    } catch (caught) {
      setFormError(getFormErrorMessage(caught))
    }
  }

  async function savePhoto(itemId: string) {
    if (!companyId || photo === undefined) return
    // The item is already saved: a failed photo must not read as a failed save.
    try {
      if (photo) {
        await setItemPhoto.mutateAsync({
          companyId,
          itemId,
          contentBase64: photo.contentBase64,
        })
      } else {
        await removeItemPhoto.mutateAsync({ companyId, itemId })
      }
      await queryClient.invalidateQueries({
        queryKey: trpc.itemPhotos.pathKey(),
      })
    } catch (caught) {
      toastActionError(caught, 'Item saved, but the photo was not')
    }
  }

  const sale = Number(form.saleRate)
  const mrp = Number(form.mrp)
  const purchase = Number(form.purchaseRate)

  return (
    <>
      <FormDialog
        dirty={dirty}
        onOpenChange={onOpenChange}
        onSubmit={() => void submit(false)}
        onSubmitAndNew={item || onCreated ? undefined : () => void submit(true)}
        open={open}
        pending={pending}
        submitLabel="Save item"
        title={item ? 'Edit item' : 'New item'}
        wide="xl"
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <ChoiceToggle
            className="sm:col-span-2"
            disabled={kindLocked}
            label="Item type"
            onValueChange={changeKind}
            options={kindOptions}
            value={form.isService ? 'service' : 'product'}
          />
          <TextField
            autoFocus
            className="sm:col-span-2"
            error={error('item-name')}
            id="item-name"
            label="Item name"
            maxLength={120}
            onValueChange={(name) => set({ name })}
            value={form.name}
          />
          <GroupField
            groups={listItemGroups([
              ...items.map((entry) => entry.itemGroup),
              form.itemGroup,
            ])}
            id="item-group"
            label="Group"
            onValueChange={changeGroup}
            value={form.itemGroup}
          />
          <Field id="item-unit" label="Unit">
            <OptionSelect
              id="item-unit"
              onValueChange={(baseUnit) =>
                set({
                  baseUnit,
                  ...(baseUnit === form.alternateUnit
                    ? { alternateUnit: '', conversionFactor: '' }
                    : {}),
                })
              }
              options={units}
              value={form.baseUnit}
            />
          </Field>
          <Field
            className="sm:col-span-2"
            error={error('item-sale')}
            hint={
              mrp > 0 && sale > mrp
                ? 'More than the MRP'
                : sale > 0 && purchase > sale
                  ? 'Less than the purchase price'
                  : undefined
            }
            id="item-sale"
            label="Sale price"
          >
            <div className="flex gap-2">
              <Input
                autoComplete="off"
                className="min-w-0 flex-1 font-mono tabular-nums"
                id="item-sale"
                inputMode="decimal"
                onChange={(event) => set({ saleRate: event.target.value })}
                placeholder="0.00"
                value={form.saleRate}
                {...errorProps('item-sale', error('item-sale'))}
              />
              <ChoiceToggle
                label="Sale price is"
                onValueChange={(value) =>
                  set({ saleRateInclusive: value === 'with' })
                }
                options={taxOptions}
                value={form.saleRateInclusive ? 'with' : 'without'}
              />
            </div>
          </Field>
          <MoneyField
            error={error('item-pur')}
            id="item-pur"
            label={
              form.isService
                ? 'Cost (without GST)'
                : 'Purchase price (without GST)'
            }
            onValueChange={(purchaseRate) => set({ purchaseRate })}
            value={form.purchaseRate}
          />
          <Field id="item-gst" label="GST rate">
            <OptionSelect
              id="item-gst"
              onValueChange={(gstRate) => set({ gstRate })}
              options={gstRateOptions.map((rate) => ({
                value: rate,
                label: formatGstRateLabel(rate),
              }))}
              value={form.gstRate}
            />
          </Field>
          <TextField
            error={error('item-hsn')}
            id="item-hsn"
            inputClassName="font-mono"
            inputMode="numeric"
            label={codeLabel}
            maxLength={8}
            onValueChange={(hsnCode) => set({ hsnCode })}
            placeholder={needsHsn ? undefined : 'Optional'}
            value={form.hsnCode}
          />
          {item || form.isService ? null : (
            <TextField
              error={error('item-open')}
              id="item-open"
              inputClassName="font-mono tabular-nums"
              inputMode="decimal"
              label="Opening stock"
              onValueChange={(openingQuantity) => set({ openingQuantity })}
              placeholder="0"
              value={form.openingQuantity}
            />
          )}
          {!item && !form.isService && opening ? (
            <>
              <MoneyField
                error={error('item-open-rate')}
                id="item-open-rate"
                label={`Cost per ${form.baseUnit}`}
                onValueChange={(openingRate) => set({ openingRate })}
                placeholder={form.purchaseRate.trim() || '0.00'}
                value={form.openingRate}
              />
              <Field id="item-open-date" label="As of">
                <DatePicker
                  formatValue={formatMediumDate}
                  id="item-open-date"
                  max={localCalendarDate()}
                  onChange={setOpeningDate}
                  value={openingDate}
                />
              </Field>
              {godowns.length > 1 ? (
                <Field id="item-open-godown" label="Kept in">
                  <OptionSelect
                    id="item-open-godown"
                    onValueChange={setOpeningGodown}
                    options={godowns.map((godown) => ({
                      value: godown.name,
                      label: godown.name,
                    }))}
                    value={openingGodown}
                  />
                </Field>
              ) : null}
              {form.tracksImei ? (
                <Button
                  className="self-end justify-self-start"
                  onClick={() => setHandsetsOpen(true)}
                  type="button"
                  variant="outline"
                >
                  IMEI {openingImeis.length} of {form.openingQuantity}
                </Button>
              ) : null}
            </>
          ) : null}
        </div>

        <FormSection
          filled={countFilled(
            form.mrp,
            form.saleDiscountPercent,
            form.wholesaleRate,
          )}
          onOpenChange={toggleSection('selling')}
          open={sections.selling}
          title="Wholesale price, discount and MRP"
        >
          <MoneyField
            error={error('item-wholesale')}
            id="item-wholesale"
            label={`Wholesale price (${form.saleRateInclusive ? 'with' : 'without'} GST)`}
            onValueChange={(wholesaleRate) => set({ wholesaleRate })}
            value={form.wholesaleRate}
          />
          <TextField
            error={error('item-wholesale-min')}
            id="item-wholesale-min"
            inputClassName="font-mono tabular-nums"
            inputMode="decimal"
            label={`From quantity (${form.baseUnit})`}
            onValueChange={(wholesaleMinQuantity) =>
              set({ wholesaleMinQuantity })
            }
            placeholder="10"
            value={form.wholesaleMinQuantity}
          />
          <TextField
            error={error('item-discount')}
            id="item-discount"
            inputClassName="font-mono tabular-nums"
            inputMode="decimal"
            label="Discount on sale price (%)"
            onValueChange={(saleDiscountPercent) =>
              set({ saleDiscountPercent })
            }
            placeholder="0"
            value={form.saleDiscountPercent}
          />
          <MoneyField
            error={error('item-mrp')}
            id="item-mrp"
            label="MRP"
            onValueChange={(value) => set({ mrp: value })}
            value={form.mrp}
          />
        </FormSection>

        {form.isService ? null : (
          <FormSection
            filled={countFilled(
              form.reorderLevel,
              form.location,
              form.alternateUnit,
              form.tracksImei ? 'yes' : '',
            )}
            onOpenChange={toggleSection('stock')}
            open={sections.stock}
            title="Stock details"
          >
            <TextField
              error={error('item-reorder')}
              id="item-reorder"
              inputClassName="font-mono tabular-nums"
              inputMode="decimal"
              label={`Low stock warning at (${form.baseUnit})`}
              onValueChange={(reorderLevel) => set({ reorderLevel })}
              placeholder="5"
              value={form.reorderLevel}
            />
            <TextField
              id="item-location"
              label="Shelf or rack"
              maxLength={120}
              onValueChange={(location) => set({ location })}
              value={form.location}
            />
            <Field id="item-alt-unit" label="Second unit">
              <OptionSelect
                id="item-alt-unit"
                onValueChange={(value) =>
                  set({ alternateUnit: value === 'none' ? '' : value })
                }
                options={[
                  { value: 'none', label: 'None' },
                  ...units.filter((unit) => unit.value !== form.baseUnit),
                ]}
                value={form.alternateUnit || 'none'}
              />
            </Field>
            {form.alternateUnit ? (
              <TextField
                error={error('item-conv')}
                id="item-conv"
                inputClassName="font-mono tabular-nums"
                inputMode="decimal"
                label={`${form.baseUnit} in one ${form.alternateUnit}`}
                onValueChange={(conversionFactor) => set({ conversionFactor })}
                placeholder="50"
                value={form.conversionFactor}
              />
            ) : null}
            <div className="flex items-center gap-2 sm:col-span-2">
              <Checkbox
                checked={form.tracksImei}
                id="item-imei"
                onCheckedChange={(checked) =>
                  set({ tracksImei: checked === true })
                }
              />
              <Label htmlFor="item-imei">
                Record the IMEI of every handset
              </Label>
            </div>
            <div className="flex items-center gap-2 sm:col-span-2">
              <Checkbox
                checked={form.tracksBatch}
                id="item-batch"
                onCheckedChange={(checked) =>
                  set({ tracksBatch: checked === true })
                }
              />
              <Label htmlFor="item-batch">Keep stock by batch and expiry</Label>
            </div>
          </FormSection>
        )}
        {item && !form.isService && form.tracksImei
          ? gaps.map((gap) => (
              <Button
                className="w-fit"
                key={gap.godownName}
                onClick={() => setNumberingGodown(gap.godownName)}
                type="button"
                variant="outline"
              >
                {gap.godownName}: IMEI {stockImeis[gap.godownName]?.length ?? 0}{' '}
                of {gap.missing}
              </Button>
            ))
          : null}

        <FormSection
          filled={countFilled(form.alias, form.barcode, form.description)}
          onOpenChange={toggleSection('more')}
          open={sections.more}
          title="Code, barcode and description"
        >
          <TextField
            id="item-alias"
            label="Item code"
            maxLength={60}
            onValueChange={(alias) => set({ alias })}
            value={form.alias}
          />
          <TextField
            error={error('item-barcode')}
            id="item-barcode"
            inputClassName="font-mono"
            inputMode="numeric"
            label="Barcode"
            onKeyDown={(event) => {
              // Scanners end with Enter; keep it from submitting the form.
              if (event.key === 'Enter') event.preventDefault()
            }}
            onValueChange={(barcode) => set({ barcode })}
            value={form.barcode}
          />
          <Field
            className="sm:col-span-2"
            id="item-description"
            label="Description"
          >
            <Textarea
              id="item-description"
              maxLength={1000}
              onChange={(event) => set({ description: event.target.value })}
              rows={3}
              value={form.description}
            />
          </Field>
        </FormSection>

        <ItemPhotoField item={item} onChange={setPhoto} value={photo} />

        {formError || gapsQuery.error ? (
          <p className="text-sm text-destructive" role="alert">
            {formError ?? gapsQuery.error?.message}
          </p>
        ) : null}
      </FormDialog>

      {gaps
        .filter((gap) => gap.godownName === numberingGodown)
        .map((gap) => (
          <HandsetDialog
            itemName={`${form.name} · ${gap.godownName}`}
            key={gap.godownName}
            onClose={() => setNumberingGodown(null)}
            onSave={(imeis) =>
              setStockImeis((current) => ({
                ...current,
                [gap.godownName]: imeis,
              }))
            }
            quantity={String(gap.missing)}
            value={stockImeis[gap.godownName] ?? []}
          />
        ))}
      {handsetsOpen ? (
        <HandsetDialog
          itemName={form.name}
          onClose={() => setHandsetsOpen(false)}
          onSave={setOpeningImeis}
          quantity={form.openingQuantity}
          value={openingImeis}
        />
      ) : null}
    </>
  )
}
