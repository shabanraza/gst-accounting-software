import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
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
import { Checkbox } from '#/components/ui/checkbox.tsx'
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
import { Textarea } from '#/components/ui/textarea.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  indianStates,
  supplyStates,
  paymentTermsOptions,
} from '#/features/app-shell/data/india-masters.ts'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { gstinError } from '#/features/tools/gstin-service.ts'
import { failForm } from '#/lib/form-validation.ts'
import { isValidStateCode } from '#/features/accounting/voucher-math.ts'
import { isExportSupply } from '#/features/gst/export-supply.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import type { OpeningBalanceSide } from '#/features/parties/party-opening-balance-service.ts'
import type {
  PartyRecord,
  PartyType,
} from '#/features/parties/party-service.ts'

type CreatePartyDialogProps = {
  open?: boolean
  onOpenChange?: (open: boolean) => void
  trigger?: React.ReactNode
  onCreated?: (party: PartyRecord) => void
  onUpdated?: (party: PartyRecord) => void
  party?: PartyRecord | null
  defaultPartyType?: PartyType
  lockPartyType?: boolean
}

export function CreatePartyDialog({
  open: controlledOpen,
  onOpenChange: controlledOnOpenChange,
  trigger,
  onCreated,
  onUpdated,
  party,
  defaultPartyType = 'customer',
  lockPartyType = false,
}: CreatePartyDialogProps) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const {
    companyId,
    ledgerBySystemKey,
    isReady,
    error: workspaceError,
  } = useWorkspace()
  const isEdit = Boolean(party)
  const [internalOpen, setInternalOpen] = React.useState(false)
  const open = controlledOpen ?? internalOpen
  const setOpen = controlledOnOpenChange ?? setInternalOpen

  const [name, setName] = React.useState('')
  const [partyType, setPartyType] = React.useState<PartyType>(defaultPartyType)
  const [gstin, setGstin] = React.useState('')
  const [pan, setPan] = React.useState('')
  const [stateCode, setStateCode] = React.useState('27')
  const [addressLine1, setAddressLine1] = React.useState('')
  const [addressLine2, setAddressLine2] = React.useState('')
  const [city, setCity] = React.useState('')
  const [pincode, setPincode] = React.useState('')
  const [contactPhone, setContactPhone] = React.useState('')
  const [contactEmail, setContactEmail] = React.useState('')
  const [shipSameAsBilling, setShipSameAsBilling] = React.useState(true)
  const [shippingAddress, setShippingAddress] = React.useState('')
  const [creditLimit, setCreditLimit] = React.useState('')
  const [paymentTermsDays, setPaymentTermsDays] = React.useState('30')
  const [priceListId, setPriceListId] = React.useState('')
  const [openingAmount, setOpeningAmount] = React.useState('')
  const [openingSide, setOpeningSide] =
    React.useState<OpeningBalanceSide>('receivable')
  const [formError, setFormError] = React.useState<string | null>(null)
  // An error about one input, shown under it.
  const [fieldError, setFieldError] = React.useState<{
    id: string
    message: string
  } | null>(null)

  const priceListsQuery = useQuery(
    trpc.inventory.listPriceLists.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )

  const openingBalancesQuery = useQuery(
    trpc.parties.listOpeningBalances.queryOptions(
      companyId && isReady && open ? { companyId } : skipToken,
    ),
  )
  const openingRecord = party
    ? (openingBalancesQuery.data ?? []).find(
        (record) => record.partyId === party.id,
      )
    : undefined
  const openingLocked = Boolean(
    openingRecord &&
    Number(openingRecord.outstandingAmount) < Number(openingRecord.amount),
  )
  const setOpeningBalance = useMutation(
    trpc.parties.setOpeningBalance.mutationOptions(),
  )
  const createParty = useMutation(trpc.parties.create.mutationOptions())
  const updateParty = useMutation(trpc.parties.update.mutationOptions())

  function loadPartyValues(entry: PartyRecord | null | undefined) {
    if (!entry) {
      resetForm()
      return
    }
    setName(entry.name)
    setPartyType(entry.partyType)
    setGstin(entry.gstin ?? '')
    setPan(entry.pan ?? '')
    setStateCode(entry.stateCode)
    setAddressLine1(entry.addressLine1 ?? '')
    setAddressLine2(entry.addressLine2 ?? '')
    setCity(entry.city ?? '')
    setPincode(entry.pincode ?? '')
    setContactPhone(entry.contactPhone ?? '')
    setContactEmail(entry.contactEmail ?? '')
    const hasDistinctShipping =
      Boolean(entry.shippingAddress?.trim()) &&
      entry.shippingAddress.trim() !== entry.billingAddress?.trim()
    setShipSameAsBilling(!hasDistinctShipping)
    setShippingAddress(hasDistinctShipping ? entry.shippingAddress : '')
    setCreditLimit(entry.creditLimit ?? '')
    setPaymentTermsDays(String(entry.paymentTermsDays))
    setPriceListId(entry.priceListId ?? '')
    setFormError(null)
    setFieldError(null)
  }

  React.useEffect(() => {
    if (!open) return
    setOpeningAmount(openingRecord ? openingRecord.amount : '')
    setOpeningSide(
      openingRecord?.side ??
        (party?.partyType === 'supplier' ? 'payable' : 'receivable'),
    )
  }, [
    open,
    party,
    openingRecord?.id,
    openingRecord?.amount,
    openingRecord?.side,
  ])

  React.useEffect(() => {
    if (open) {
      loadPartyValues(party)
      if (!party) {
        setPartyType(defaultPartyType)
      }
    }
  }, [open, party, defaultPartyType])

  function resetForm() {
    setName('')
    setPartyType(defaultPartyType)
    setGstin('')
    setPan('')
    setStateCode('27')
    setAddressLine1('')
    setAddressLine2('')
    setCity('')
    setPincode('')
    setContactPhone('')
    setContactEmail('')
    setShipSameAsBilling(true)
    setShippingAddress('')
    setCreditLimit('')
    setPaymentTermsDays('30')
    setPriceListId('')
    setOpeningAmount('')
    setOpeningSide('receivable')
    setFormError(null)
    setFieldError(null)
  }

  function failField(id: string, message: string) {
    document.getElementById(id)?.focus()
    return failForm(
      (value) => setFieldError(value ? { id, message: value } : null),
      message,
    )
  }

  function invalidProps(id: string) {
    return fieldError?.id === id
      ? { 'aria-invalid': true, 'aria-describedby': `${id}-error` }
      : {}
  }

  function errorUnder(id: string) {
    return fieldError?.id === id ? (
      <p className="text-sm text-destructive" id={`${id}-error`} role="alert">
        {fieldError.message}
      </p>
    ) : null
  }

  function handleOpenChange(next: boolean) {
    setOpen(next)
    if (!next) resetForm()
  }

  async function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setFormError(null)
    setFieldError(null)
    if (!companyId) {
      setFormError(
        isReady
          ? (workspaceError ??
              'No active company. Open Companies and create one.')
          : 'Workspace is still loading. Try again in a moment.',
      )
      return
    }
    if (!name.trim()) {
      return failField('party-name', 'Party name is required.')
    }
    if (!isValidStateCode(stateCode)) {
      return failForm(setFormError, 'State must be a valid 2-digit state code.')
    }

    const gstinMessage =
      gstin.trim().toUpperCase() === (party?.gstin ?? '')
        ? null
        : gstinError(gstin)
    if (gstinMessage) {
      return failField('party-gstin', gstinMessage)
    }

    const abroad = isExportSupply(stateCode)
    if (abroad && partyType !== 'customer') {
      return failForm(setFormError, 'Only customers can be outside India.')
    }
    if (abroad && gstin.trim()) {
      return failField(
        'party-gstin',
        'A customer outside India cannot have a GSTIN.',
      )
    }
    // An export invoice has to show the buyer's address and country.
    if (abroad && !(addressLine1.trim() && city.trim())) {
      return failField(
        !addressLine1.trim() ? 'party-addr1' : 'party-city',
        'Address, city and country are required outside India.',
      )
    }

    const receivableAccountId = ledgerBySystemKey.customer_receivable ?? null
    const payableAccountId = ledgerBySystemKey.supplier_payable ?? null

    if (
      !isEdit &&
      (partyType === 'customer' || partyType === 'both') &&
      !receivableAccountId
    ) {
      setFormError('Receivable ledger is missing for this company')
      toast.error('Receivable ledger is missing for this company.')
      return
    }
    if (
      !isEdit &&
      (partyType === 'supplier' || partyType === 'both') &&
      !payableAccountId
    ) {
      setFormError('Payable ledger is missing for this company')
      toast.error('Payable ledger is missing for this company.')
      return
    }

    if (
      gstin.trim() &&
      !(addressLine1.trim() && city.trim() && pincode.trim())
    ) {
      return failField(
        !addressLine1.trim()
          ? 'party-addr1'
          : !city.trim()
            ? 'party-city'
            : 'party-pincode',
        'Billing address, city and PIN code are required for a GST-registered party',
      )
    }

    const openingTrimmed = openingAmount.trim()
    if (openingTrimmed && !/^\d+(\.\d{1,2})?$/.test(openingTrimmed)) {
      return failField('party-opening', 'Opening balance must be a valid amount.')
    }

    const contactPayload = {
      pan: pan.trim(),
      addressLine1: addressLine1.trim(),
      addressLine2: addressLine2.trim(),
      city: city.trim(),
      pincode: pincode.trim(),
      contactPhone: contactPhone.trim(),
      contactEmail: contactEmail.trim(),
      billingAddress: '',
      shippingAddress: shipSameAsBilling ? '' : shippingAddress.trim(),
    }

    // Saves the opening balance only when it changed, since it posts to the
    // books.
    async function saveOpeningBalance(partyId: string) {
      if (!companyId) return
      const next = openingTrimmed ? Number(openingTrimmed).toFixed(2) : ''
      const current = openingRecord?.amount ?? ''
      const sameSide = !openingRecord || openingRecord.side === openingSide
      if (next === current && sameSide) return
      if (!next && !openingRecord) return
      await setOpeningBalance.mutateAsync({
        companyId,
        partyId,
        side: openingSide,
        amount: next,
      })
      await queryClient.invalidateQueries({
        queryKey: trpc.parties.listOpeningBalances.queryKey({ companyId }),
      })
    }

    setFormError(null)
    try {
      if (isEdit && party) {
        const updated = await updateParty.mutateAsync({
          id: party.id,
          companyId,
          name: name.trim(),
          partyType,
          gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
          stateCode,
          creditLimit: creditLimit.trim() || null,
          paymentTermsDays: Number(paymentTermsDays) || 0,
          priceListId: priceListId || null,
          ...contactPayload,
        })
        await saveOpeningBalance(updated.id)
        await queryClient.invalidateQueries({
          queryKey: trpc.parties.list.queryKey({ companyId }),
        })
        resetForm()
        setOpen(false)
        toast.success('Party updated.')
        onUpdated?.(updated)
        return
      }

      const created = await createParty.mutateAsync({
        companyId,
        name: name.trim(),
        partyType,
        gstin: gstin.trim() ? gstin.trim().toUpperCase() : null,
        stateCode,
        creditLimit: creditLimit.trim() || null,
        paymentTermsDays: Number(paymentTermsDays) || 0,
        receivableAccountId:
          partyType === 'supplier' ? null : receivableAccountId,
        payableAccountId: partyType === 'customer' ? null : payableAccountId,
        priceListId: priceListId || null,
        ...contactPayload,
      })
      await queryClient.invalidateQueries({
        queryKey: trpc.parties.list.queryKey({ companyId }),
      })
      try {
        await saveOpeningBalance(created.id)
      } catch (error) {
        // The party is saved either way; the balance can be set again from Edit.
        toast.error(
          `Party created, but the opening balance was not saved: ${getFormErrorMessage(error)}`,
        )
      }
      resetForm()
      setOpen(false)
      toast.success('Party created.')
      onCreated?.(created)
    } catch (error) {
      setFormError(getFormErrorMessage(error))
    }
  }

  const saving =
    createParty.isPending ||
    updateParty.isPending ||
    setOpeningBalance.isPending

  const dialog = (
    <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
      <DialogHeader>
        <DialogTitle>{isEdit ? 'Edit party' : 'New party'}</DialogTitle>
        <DialogDescription>
          Billing address, GST/PAN, and contact details print on tax invoices.
        </DialogDescription>
      </DialogHeader>
      <form className="flex flex-col gap-4" onSubmit={handleSubmit}>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5 sm:col-span-2">
            <Label className="text-sm" htmlFor="party-name">
              Name
            </Label>
            <Input
              {...invalidProps('party-name')}
              id="party-name"
              onChange={(event) => setName(event.target.value)}
              placeholder="Legal / trade name"
              required
              value={name}
            />
            {errorUnder('party-name')}
          </div>
          {!lockPartyType ? (
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-medium">Type</span>
              <Select
                onValueChange={(value) => setPartyType(value as PartyType)}
                value={partyType}
              >
                <SelectTrigger className="w-full">
                  <SelectValue placeholder="Type" />
                </SelectTrigger>
                <SelectContent position="popper">
                  <SelectGroup>
                    <SelectItem value="customer">Customer</SelectItem>
                    <SelectItem value="supplier">Supplier</SelectItem>
                    <SelectItem value="both">Both</SelectItem>
                  </SelectGroup>
                </SelectContent>
              </Select>
            </div>
          ) : null}
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">State / POS</span>
            <Select onValueChange={setStateCode} value={stateCode}>
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectGroup>
                  {(partyType === 'customer'
                    ? supplyStates
                    : indianStates
                  ).map((state) => (
                    <SelectItem key={state.code} value={state.code}>
                      {state.name} ({state.code})
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="party-gstin">
              GSTIN
            </Label>
            <Input
              {...invalidProps('party-gstin')}
              id="party-gstin"
              onChange={(event) => setGstin(event.target.value)}
              placeholder="Optional · unregistered if blank"
              value={gstin}
            />
            {errorUnder('party-gstin')}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="party-pan">
              PAN
            </Label>
            <Input
              id="party-pan"
              onChange={(event) => setPan(event.target.value)}
              placeholder="ABCDE1234F"
              value={pan}
            />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <p className="text-sm font-medium">Billing address</p>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label className="text-sm" htmlFor="party-addr1">
                Address line 1
              </Label>
              <Input
                {...invalidProps('party-addr1')}
                id="party-addr1"
                onChange={(event) => setAddressLine1(event.target.value)}
                placeholder="Shop / building / street"
                value={addressLine1}
              />
              {errorUnder('party-addr1')}
            </div>
            <div className="flex flex-col gap-1.5 sm:col-span-2">
              <Label className="text-sm" htmlFor="party-addr2">
                Address line 2
              </Label>
              <Input
                id="party-addr2"
                onChange={(event) => setAddressLine2(event.target.value)}
                placeholder="Area, landmark"
                value={addressLine2}
              />
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-sm" htmlFor="party-city">
                {isExportSupply(stateCode) ? 'City and country' : 'City'}
              </Label>
              <Input
                {...invalidProps('party-city')}
                id="party-city"
                onChange={(event) => setCity(event.target.value)}
                value={city}
              />
              {errorUnder('party-city')}
            </div>
            <div className="flex flex-col gap-1.5">
              <Label className="text-sm" htmlFor="party-pincode">
                PIN code
              </Label>
              <Input
                {...invalidProps('party-pincode')}
                id="party-pincode"
                onChange={(event) => setPincode(event.target.value)}
                value={pincode}
              />
              {errorUnder('party-pincode')}
            </div>
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="party-phone">
              Phone
            </Label>
            <Input
              id="party-phone"
              onChange={(event) => setContactPhone(event.target.value)}
              value={contactPhone}
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="party-email">
              Email
            </Label>
            <Input
              id="party-email"
              onChange={(event) => setContactEmail(event.target.value)}
              type="email"
              value={contactEmail}
            />
          </div>
        </div>

        <div className="flex flex-col gap-3">
          <div className="flex items-center gap-2">
            <Checkbox
              checked={shipSameAsBilling}
              id="party-ship-same"
              onCheckedChange={(checked) =>
                setShipSameAsBilling(checked === true)
              }
            />
            <Label htmlFor="party-ship-same">Ship-to same as billing</Label>
          </div>
          {!shipSameAsBilling ? (
            <div className="flex flex-col gap-1.5">
              <Label className="text-sm" htmlFor="party-ship">
                Shipping address
              </Label>
              <Textarea
                id="party-ship"
                onChange={(event) => setShippingAddress(event.target.value)}
                placeholder="Full ship-to address if different"
                rows={3}
                value={shippingAddress}
              />
            </div>
          ) : null}
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Payment terms</span>
            <Select
              onValueChange={setPaymentTermsDays}
              value={paymentTermsDays}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectGroup>
                  {paymentTermsOptions.map((term) => (
                    <SelectItem key={term.days} value={String(term.days)}>
                      {term.label}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="party-credit">
              Credit limit
            </Label>
            <Input
              id="party-credit"
              onChange={(event) => setCreditLimit(event.target.value)}
              placeholder="e.g. 100000.00"
              value={creditLimit}
            />
          </div>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="flex flex-col gap-1.5">
            <Label className="text-sm" htmlFor="party-opening">
              Opening balance
            </Label>
            <Input
              disabled={openingLocked}
              {...invalidProps('party-opening')}
              id="party-opening"
              inputMode="decimal"
              onChange={(event) => setOpeningAmount(event.target.value)}
              placeholder="0.00"
              value={openingAmount}
            />
            {errorUnder('party-opening')}
          </div>
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Balance type</span>
            <Select
              disabled={openingLocked}
              onValueChange={(value) =>
                setOpeningSide(value as OpeningBalanceSide)
              }
              value={openingSide}
            >
              <SelectTrigger className="w-full">
                <SelectValue />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectGroup>
                  <SelectItem value="receivable">To receive (Dr)</SelectItem>
                  <SelectItem value="payable">To pay (Cr)</SelectItem>
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        </div>

        {(partyType === 'customer' || partyType === 'both') &&
        (priceListsQuery.data ?? []).length > 0 ? (
          <div className="flex flex-col gap-1.5">
            <span className="text-sm font-medium">Price list</span>
            <Select
              onValueChange={(value) =>
                setPriceListId(value === 'none' ? '' : value)
              }
              value={priceListId || 'none'}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Default item rates" />
              </SelectTrigger>
              <SelectContent position="popper">
                <SelectGroup>
                  <SelectItem value="none">Default item rates</SelectItem>
                  {(priceListsQuery.data ?? []).map((list) => (
                    <SelectItem key={list.id} value={list.id}>
                      {list.name}
                    </SelectItem>
                  ))}
                </SelectGroup>
              </SelectContent>
            </Select>
          </div>
        ) : null}

        {formError ? (
          <p className="text-sm text-destructive">{formError}</p>
        ) : null}
        <DialogFooter>
          <Button disabled={saving} type="submit">
            {saving ? 'Saving…' : isEdit ? 'Save changes' : 'Save'}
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
