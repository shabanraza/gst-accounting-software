import * as React from 'react'
import { PlusIcon } from 'lucide-react'
import { HandsetDialog } from '#/features/inventory/components/handset-dialog.tsx'
import type { ImeiPair } from '#/features/inventory/item-unit-service.ts'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '#/components/ui/dialog.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  formatGstRateLabel,
  gstRateOptions,
  unitOptions,
  uqcForUnit,
} from '#/features/app-shell/data/india-masters.ts'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { unsignedNumberSchema } from '#/lib/amount-schema.ts'
import { failForm } from '#/lib/form-validation.ts'
import { quantitySchema } from '#/lib/quantity-schema.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import {
  findItemGroup,
  listItemGroups,
} from '#/features/inventory/item-groups.ts'
import type { ItemRecord } from '#/features/inventory/item-service.ts'

const ADD_GROUP = '__add_group__'

const emptyForm = {
  name: '',
  alias: '',
  barcode: '',
  group: 'Fabrics',
  hsnCode: '',
  gstRate: '5.00',
  baseUnit: 'Meter',
  uqc: 'MTR',
  altUnit: 'none',
  conversionFactor: '',
  purchaseRate: '',
  saleRate: '',
  mrp: '',
  reorderLevel: '',
  openingQuantity: '',
  openingGodown: '',
  tracksInventory: 'yes',
  tracksImei: 'no',
}

function formFromItem(item: ItemRecord): typeof emptyForm {
  return {
    ...emptyForm,
    name: item.name,
    alias: item.alias,
    barcode: item.barcode ?? '',
    group: item.itemGroup,
    hsnCode: item.hsnCode,
    gstRate: item.gstRate,
    baseUnit: item.baseUnit,
    uqc: uqcForUnit(item.baseUnit),
    altUnit: item.alternateUnit || 'none',
    conversionFactor: item.alternateUnit ? item.conversionFactor : '',
    purchaseRate: item.purchaseRate,
    saleRate: item.saleRate,
    mrp: item.mrp,
    reorderLevel: item.reorderLevel,
    tracksInventory: item.tracksInventory ? 'yes' : 'no',
    tracksImei: item.tracksImei ? 'yes' : 'no',
  }
}

type CreateItemDialogProps = {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: React.ReactNode
  onCreated?: (item: ItemRecord) => void
  /** Edits this item instead of creating a new one. */
  item?: ItemRecord
}

export function CreateItemDialog({
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  trigger,
  onCreated,
  item,
}: CreateItemDialogProps) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, isReady, error: workspaceError, godowns } = useWorkspace()
  const godownNames = godowns.map((entry) => entry.name)
  const defaultGodown =
    (godowns.find((entry) => entry.isDefault) ?? godowns.at(0))?.name ?? ''

  const [internalOpen, setInternalOpen] = React.useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = controlledOnOpenChange ?? setInternalOpen

  const [form, setForm] = React.useState(() =>
    item ? formFromItem(item) : emptyForm,
  )
  const [openingImeis, setOpeningImeis] = React.useState<Array<ImeiPair>>([])
  const [handsetsOpen, setHandsetsOpen] = React.useState(false)
  const [formError, setFormError] = React.useState<string | null>(null)

  const itemsQuery = useQuery({
    ...trpc.inventory.listItems.queryOptions({ companyId: companyId ?? '' }),
    enabled: Boolean(open && companyId),
  })
  const [addedGroups, setAddedGroups] = React.useState<Array<string>>([])
  // The name being typed for a new group; null while picking from the list.
  const [newGroup, setNewGroup] = React.useState<string | null>(null)
  const newGroupRef = React.useRef<HTMLInputElement>(null)
  const groups = listItemGroups([
    ...(itemsQuery.data ?? []).map((entry) => entry.itemGroup),
    ...addedGroups,
    form.group,
  ])

  const createItem = useMutation(
    trpc.inventory.createItemWithOpening.mutationOptions(),
  )
  const updateItem = useMutation(trpc.inventory.updateItem.mutationOptions())
  const numberStock = useMutation(trpc.inventory.numberStock.mutationOptions())
  // Handsets already in stock that still need their numbers, by godown.
  const gapsQuery = useQuery({
    ...trpc.inventory.handsetGaps.queryOptions({
      companyId: companyId ?? '',
      itemId: item?.id ?? '',
    }),
    enabled: Boolean(open && item && companyId),
  })
  const gaps = item ? (gapsQuery.data ?? []) : []
  const [stockImeis, setStockImeis] = React.useState<
    Record<string, Array<ImeiPair> | undefined>
  >({})
  const [numberingGodown, setNumberingGodown] = React.useState<string | null>(
    null,
  )
  const isSaving = createItem.isPending || updateItem.isPending

  function updateForm(field: string, value: string) {
    setForm((current) => {
      const next = { ...current, [field]: value }
      // A phone is counted in pieces, taxed at 18% and tracked by IMEI.
      if (field === 'group' && value === 'Mobiles' && !item) {
        next.tracksImei = 'yes'
        next.baseUnit = 'Nos'
        next.gstRate = '18.00'
      }
      next.uqc = uqcForUnit(next.baseUnit)
      return next
    })
  }

  /** Selects the typed group; an empty name keeps the one chosen before. */
  function commitNewGroup() {
    const group = findItemGroup(groups, newGroup ?? '')
    setNewGroup(null)
    if (!group) return
    setAddedGroups((current) => [...current, group])
    updateForm('group', group)
  }

  function resetForm() {
    setNewGroup(null)
    setAddedGroups([])
    setForm(item ? formFromItem(item) : emptyForm)
    setFormError(null)
    setOpeningImeis([])
    setStockImeis({})
  }

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) resetForm()
  }

  async function handleCreate(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!companyId) {
      setFormError(
        isReady
          ? (workspaceError ??
              'No active company. Open Companies and create one.')
          : 'Workspace is still loading. Try again in a moment.',
      )
      return
    }
    if (!form.name.trim()) {
      return failForm(setFormError, 'Item name is required.')
    }
    if (!form.hsnCode.trim()) {
      return failForm(setFormError, 'HSN code is required.')
    }
    const numberFields = [
      form.altUnit !== 'none' && {
        label: 'Conversion',
        value: form.conversionFactor,
        schema: unsignedNumberSchema,
      },
      {
        label: 'Purchase rate',
        value: form.purchaseRate,
        schema: unsignedNumberSchema,
      },
      {
        label: 'Sale rate',
        value: form.saleRate,
        schema: unsignedNumberSchema,
      },
      { label: 'MRP', value: form.mrp, schema: unsignedNumberSchema },
      {
        label: 'Reorder level',
        value: form.reorderLevel,
        schema: quantitySchema,
      },
      !item &&
        form.tracksInventory === 'yes' && {
          label: 'Opening stock qty',
          value: form.openingQuantity,
          schema: quantitySchema,
        },
    ]
    for (const field of numberFields) {
      if (!field) continue
      const error = field.schema.safeParse(field.value).error?.issues[0]
      if (error) {
        return failForm(setFormError, `${field.label}: ${error.message}.`)
      }
    }

    const tracksImei =
      form.tracksInventory === 'yes' && form.tracksImei === 'yes'
    if (
      !item &&
      tracksImei &&
      Number(form.openingQuantity || 0) !== openingImeis.length
    ) {
      return failForm(
        setFormError,
        'Enter IMEI numbers for every handset in the opening stock.',
      )
    }

    const numbering = Boolean(item) && tracksImei && gaps.length > 0
    if (
      numbering &&
      gaps.some((gap) => {
        const entered = stockImeis[gap.godownName]?.length ?? 0
        // An item already tracked can be numbered a few at a time.
        return item?.tracksImei
          ? entered > gap.missing
          : entered !== gap.missing
      })
    ) {
      return failForm(
        setFormError,
        item?.tracksImei
          ? 'There are more IMEI numbers than handsets in stock.'
          : 'Enter IMEI numbers for every handset in stock.',
      )
    }

    setFormError(null)
    const details = {
      companyId,
      name: form.name.trim(),
      alias: form.alias.trim(),
      barcode: form.barcode.trim(),
      itemGroup: form.group,
      hsnCode: form.hsnCode.trim(),
      gstRate: form.gstRate,
      baseUnit: form.baseUnit,
      alternateUnit: form.altUnit === 'none' ? '' : form.altUnit,
      conversionFactor:
        form.altUnit === 'none' ? '1' : form.conversionFactor || '1',
      mrp: form.mrp || '0.00',
      reorderLevel: form.reorderLevel || '0',
      purchaseRate: form.purchaseRate || '0.00',
      saleRate: form.saleRate || '0.00',
      tracksInventory: form.tracksInventory === 'yes',
      tracksImei,
    }
    try {
      if (item) {
        const numberNow = numbering && Object.keys(stockImeis).length > 0
        await updateItem.mutateAsync({
          ...details,
          itemId: item.id,
          // Numbering the stock is what switches tracking on.
          tracksImei: numberNow ? item.tracksImei : tracksImei,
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
            form.tracksInventory === 'yes' && form.openingQuantity.trim()
              ? form.openingQuantity.trim()
              : null,
          openingOccurredOn: new Date().toISOString().slice(0, 10),
          openingGodown: form.openingGodown || defaultGodown,
          openingImeis: tracksImei ? openingImeis : undefined,
        })
        onCreated?.(result.item)
      }
      await queryClient.invalidateQueries({
        queryKey: trpc.inventory.pathKey(),
      })
      resetForm()
      setOpen(false)
      toast.success(item ? 'Item updated.' : 'Item created.')
    } catch (error) {
      setFormError(getFormErrorMessage(error))
    }
  }

  const dialog = (
    <DialogContent
      className="max-h-[90vh] overflow-y-auto sm:max-w-2xl"
      onEscapeKeyDown={(event) => {
        // Escape leaves the new group first, not the whole form.
        if (newGroup === null) return
        event.preventDefault()
        setNewGroup(null)
      }}
    >
      <DialogHeader>
        <DialogTitle>{item ? 'Edit item' : 'New item'}</DialogTitle>
        <DialogDescription>
          {item
            ? 'Barcode, HSN, GST rate, units and rates.'
            : 'HSN, GST rate, units, rates and any stock you already have.'}
        </DialogDescription>
      </DialogHeader>
      <form className="flex flex-col gap-4" onSubmit={handleCreate}>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label className="text-sm" htmlFor="item-name">
              Item name
            </Label>
            <Input
              id="item-name"
              onChange={(event) => updateForm('name', event.target.value)}
              required
              value={form.name}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="item-alias">
              Alias / code
            </Label>
            <Input
              id="item-alias"
              onChange={(event) => updateForm('alias', event.target.value)}
              value={form.alias}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="item-barcode">
              Barcode (EAN / UPC)
            </Label>
            <Input
              id="item-barcode"
              inputMode="numeric"
              onChange={(event) => updateForm('barcode', event.target.value)}
              onKeyDown={(event) => {
                // Scanners end with Enter; keep it from submitting the form.
                if (event.key === 'Enter') event.preventDefault()
              }}
              placeholder="Optional"
              value={form.barcode}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Item group</span>
            {newGroup === null ? (
              <Select
                onValueChange={(value) =>
                  value === ADD_GROUP
                    ? setNewGroup('')
                    : updateForm('group', value)
                }
                value={form.group}
              >
                <SelectTrigger aria-label="Item group" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent
                  onCloseAutoFocus={(event) => {
                    if (!newGroupRef.current) return
                    event.preventDefault()
                    newGroupRef.current.focus()
                  }}
                >
                  <SelectGroup>
                    {groups.map((group) => (
                      <SelectItem key={group} value={group}>
                        {group}
                      </SelectItem>
                    ))}
                  </SelectGroup>
                  <SelectSeparator />
                  <SelectGroup>
                    <SelectItem value={ADD_GROUP}>
                      <PlusIcon className="text-muted-foreground" />
                      Add new group…
                    </SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            ) : (
              <Input
                aria-label="New item group"
                autoFocus
                maxLength={60}
                onBlur={commitNewGroup}
                onChange={(event) => setNewGroup(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') {
                    event.preventDefault()
                    commitNewGroup()
                  }
                }}
                placeholder="Group name"
                ref={newGroupRef}
                value={newGroup}
              />
            )}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="item-hsn">
              HSN / SAC
            </Label>
            <Input
              id="item-hsn"
              onChange={(event) => updateForm('hsnCode', event.target.value)}
              required
              value={form.hsnCode}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">GST tax slab</span>
            <Select
              onValueChange={(value) => updateForm('gstRate', value)}
              value={form.gstRate}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {gstRateOptions.map((rate) => (
                    <SelectItem key={rate} value={rate}>
                      {formatGstRateLabel(rate)}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Main unit</span>
            <Select
              onValueChange={(value) => updateForm('baseUnit', value)}
              value={form.baseUnit}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  {unitOptions.map((unit) => (
                    <SelectItem key={unit.label} value={unit.label}>
                      {unit.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">UQC (GST return)</span>
            <Input readOnly value={form.uqc} />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Alternate unit</span>
            <Select
              onValueChange={(value) => updateForm('altUnit', value)}
              value={form.altUnit}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="none">None</SelectItem>
                  {unitOptions
                    .filter((unit) => unit.label !== form.baseUnit)
                    .map((unit) => (
                      <SelectItem key={unit.label} value={unit.label}>
                        {unit.label}
                      </SelectItem>
                    ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="item-conv">
              Conversion (1 alt = ? main)
            </Label>
            <Input
              disabled={form.altUnit === 'none'}
              id="item-conv"
              onChange={(event) =>
                updateForm('conversionFactor', event.target.value)
              }
              placeholder="e.g. 50"
              value={form.conversionFactor}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="item-pur">
              Purchase rate
            </Label>
            <Input
              id="item-pur"
              onChange={(event) =>
                updateForm('purchaseRate', event.target.value)
              }
              value={form.purchaseRate}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="item-sale">
              Sale rate
            </Label>
            <Input
              id="item-sale"
              onChange={(event) => updateForm('saleRate', event.target.value)}
              value={form.saleRate}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="item-mrp">
              MRP
            </Label>
            <Input
              id="item-mrp"
              onChange={(event) => updateForm('mrp', event.target.value)}
              placeholder="Optional"
              value={form.mrp}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="item-reorder">
              Reorder level
            </Label>
            <Input
              id="item-reorder"
              onChange={(event) =>
                updateForm('reorderLevel', event.target.value)
              }
              placeholder="Optional"
              value={form.reorderLevel}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Track inventory</span>
            <Select
              onValueChange={(value) => updateForm('tracksInventory', value)}
              value={form.tracksInventory}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectGroup>
                  <SelectItem value="yes">Yes — stock item</SelectItem>
                  <SelectItem value="no">No — service / non-stock</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          {form.tracksInventory === 'yes' ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Track IMEI</span>
              <Select
                onValueChange={(value) => updateForm('tracksImei', value)}
                value={form.tracksImei}
              >
                <SelectTrigger aria-label="Track IMEI" className="w-full">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectGroup>
                    <SelectItem value="no">No</SelectItem>
                    <SelectItem value="yes">Yes — each handset</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          ) : null}
          {item ? null : (
            <>
              <div className="flex flex-col gap-1.5">
                <Label className="text-sm" htmlFor="item-open">
                  Opening stock qty
                </Label>
                <Input
                  disabled={form.tracksInventory !== 'yes'}
                  id="item-open"
                  onChange={(event) =>
                    updateForm('openingQuantity', event.target.value)
                  }
                  placeholder="Optional"
                  value={form.openingQuantity}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <span className="text-sm font-medium">Opening godown</span>
                <Select
                  disabled={form.tracksInventory !== 'yes'}
                  onValueChange={(value) => updateForm('openingGodown', value)}
                  value={form.openingGodown || defaultGodown}
                >
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectGroup>
                      {godownNames.map((godown) => (
                        <SelectItem key={godown} value={godown}>
                          {godown}
                        </SelectItem>
                      ))}
                    </SelectGroup>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}
        </div>
        {!item &&
        form.tracksInventory === 'yes' &&
        form.tracksImei === 'yes' &&
        Number(form.openingQuantity) > 0 ? (
          <Button
            className="w-fit"
            onClick={() => setHandsetsOpen(true)}
            type="button"
            variant="outline"
          >
            IMEI {openingImeis.length} of {form.openingQuantity}
          </Button>
        ) : null}
        {form.tracksInventory === 'yes' && form.tracksImei === 'yes'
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
        {gapsQuery.error ? (
          <p className="text-sm text-destructive">{gapsQuery.error.message}</p>
        ) : null}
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
        {formError ? (
          <p className="text-sm text-destructive">{formError}</p>
        ) : null}
        <DialogFooter>
          <Button disabled={isSaving} type="submit">
            {isSaving ? 'Saving…' : 'Save item'}
          </Button>
        </DialogFooter>
      </form>
    </DialogContent>
  )

  if (trigger) {
    return (
      <Dialog onOpenChange={handleOpenChange} open={open}>
        <DialogTrigger asChild>{trigger}</DialogTrigger>
        {dialog}
      </Dialog>
    )
  }

  return (
    <Dialog onOpenChange={handleOpenChange} open={open}>
      {dialog}
    </Dialog>
  )
}
