import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { TriangleAlertIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Checkbox } from '#/components/ui/checkbox.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import { Textarea } from '#/components/ui/textarea.tsx'
import { isValidStateCode } from '#/features/accounting/voucher-math.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  indianStates,
  paymentTermsOptions,
  supplyStates,
} from '#/features/app-shell/data/india-masters.ts'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import {
  Field,
  FormDialog,
  MoneyField,
  OptionSelect,
  TextField,
  amountProblem,
  errorProps,
  useFormProblems,
} from '#/features/banking/components/cash-bank-form.tsx'
import {
  EXPORT_STATE_CODE,
  isExportSupply,
} from '#/features/gst/export-supply.ts'
import { ChoiceToggle } from '#/features/masters/components/choice-toggle.tsx'
import { FormSection } from '#/features/masters/components/form-section.tsx'
import { GroupField } from '#/features/masters/components/group-field.tsx'
import { usePartiesList } from '#/features/masters/use-master-data.ts'
import {
  emailProblem,
  findPartyMatches,
  listPartyGroups,
  panProblem,
  phoneProblem,
  pincodeProblem,
} from '#/features/parties/party-form-checks.ts'
import { useCompanySettings } from '#/features/settings/use-company-settings.ts'
import { gstinError, validateGstin } from '#/features/tools/gstin-service.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { currentFinancialYearStart } from '#/lib/gst-period.ts'

import type { OpeningBalanceSide } from '#/features/parties/party-opening-balance-service.ts'
import type {
  PartyGstType,
  PartyRecord,
  PartyType,
} from '#/features/parties/party-service.ts'

type CreatePartyDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called with the saved party; the form then closes. */
  onCreated?: (party: PartyRecord) => void
  /** The party to edit; a new one when left out. */
  party?: PartyRecord | null
  defaultPartyType?: PartyType
  lockPartyType?: boolean
}

type Section = 'address' | 'credit' | 'more'

/** Which folded section holds a field, so a problem there opens it. */
const sectionOf: Partial<Record<string, Section>> = {
  'party-addr1': 'address',
  'party-city': 'address',
  'party-pincode': 'address',
  'party-credit': 'credit',
  'party-whatsapp': 'more',
  'party-email': 'more',
  'party-pan': 'more',
}

const typeOptions = [
  { value: 'customer', label: 'Customer' },
  { value: 'supplier', label: 'Supplier' },
  { value: 'both', label: 'Both' },
] as const

const openingSideOptions = [
  { value: 'receivable', label: 'To receive' },
  { value: 'payable', label: 'To pay' },
] as const

const countFilled = (...values: Array<string>) =>
  values.filter((value) => value.trim()).length

export function CreatePartyDialog(props: CreatePartyDialogProps) {
  // A new form each time it opens, and after "Save & new".
  const [round, setRound] = React.useState(0)
  if (!props.open) return null
  return (
    <PartyForm
      key={`${props.party?.id ?? 'new'}-${round}`}
      {...props}
      onSavedAndNew={() => setRound((current) => current + 1)}
    />
  )
}

function PartyForm({
  open,
  onOpenChange,
  onCreated,
  onSavedAndNew,
  party,
  defaultPartyType = 'customer',
  lockPartyType = false,
}: CreatePartyDialogProps & { onSavedAndNew: () => void }) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const {
    companyId,
    company,
    capabilities,
    ledgerBySystemKey,
    isReady,
    error: workspaceError,
  } = useWorkspace()
  const settings = useCompanySettings()
  const parties = usePartiesList().data
  const canSetOpening = capabilities.includes('post_voucher')

  const [initial] = React.useState(() => {
    const billing = party?.billingAddress?.trim()
    const shipping = party?.shippingAddress?.trim() ?? ''
    return {
      name: party?.name ?? '',
      partyType: party?.partyType ?? defaultPartyType,
      gstin: party?.gstin ?? '',
      pan: party?.pan ?? '',
      stateCode: party?.stateCode ?? company?.stateCode ?? '27',
      addressLine1: party?.addressLine1 ?? '',
      addressLine2: party?.addressLine2 ?? '',
      city: party?.city ?? '',
      pincode: party?.pincode ?? '',
      contactPhone: party?.contactPhone ?? '',
      contactEmail: party?.contactEmail ?? '',
      shipSameAsBilling: !shipping || shipping === billing,
      shippingAddress: shipping === billing ? '' : shipping,
      creditLimit: party?.creditLimit ?? '',
      // Empty means the company's usual terms.
      paymentTermsDays: party ? String(party.paymentTermsDays) : '',
      priceListId: party?.priceListId ?? '',
      wholesalePrice: party?.wholesalePrice ?? false,
      partyGroup: party?.partyGroup ?? '',
      whatsappNumber: party?.whatsappNumber ?? '',
      gstType: party?.gstType ?? '',
    }
  })
  const [form, setForm] = React.useState(initial)
  const [opening, setOpening] = React.useState<{
    amount?: string
    side?: OpeningBalanceSide
    asOfDate?: string
  }>({})
  const [sections, setSections] = React.useState<Record<Section, boolean>>({
    address: false,
    credit: false,
    more: false,
  })
  const [formError, setFormError] = React.useState<string | null>(null)
  // The party is saved but its opening balance is not: the next save only
  // tries the balance again.
  const [savedParty, setSavedParty] = React.useState<PartyRecord | null>(null)

  const set = (values: Partial<typeof form>) =>
    setForm((current) => ({ ...current, ...values }))
  const toggleSection = (section: Section) => (next: boolean) =>
    setSections((current) => ({ ...current, [section]: next }))

  const priceListsQuery = useQuery(
    trpc.inventory.listPriceLists.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const openingBalancesQuery = useQuery(
    trpc.parties.listOpeningBalances.queryOptions(
      companyId && isReady && party ? { companyId } : skipToken,
    ),
  )
  const openingRecord = openingBalancesQuery.data?.find(
    (record) => record.partyId === party?.id,
  )
  const openingLocked =
    (Boolean(party) && !openingBalancesQuery.data) ||
    Boolean(
      openingRecord &&
      Number(openingRecord.outstandingAmount) < Number(openingRecord.amount),
    )
  const openingAmount = opening.amount ?? openingRecord?.amount ?? ''
  const openingSide =
    opening.side ??
    openingRecord?.side ??
    (form.partyType === 'supplier' ? 'payable' : 'receivable')
  const openingDate = opening.asOfDate ?? openingRecord?.asOfDate ?? ''

  const createParty = useMutation(trpc.parties.create.mutationOptions())
  const updateParty = useMutation(trpc.parties.update.mutationOptions())
  const setOpeningBalance = useMutation(
    trpc.parties.setOpeningBalance.mutationOptions(),
  )
  const pending =
    createParty.isPending ||
    updateParty.isPending ||
    setOpeningBalance.isPending

  const abroad = isExportSupply(form.stateCode)
  const registered = Boolean(form.gstin.trim())
  const needsAddress = registered || abroad
  const gstinResult = validateGstin(form.gstin)
  const matches = findPartyMatches(parties, {
    id: party?.id ?? savedParty?.id,
    name: form.name,
    gstin: form.gstin,
    phone: form.contactPhone,
  })

  const problems = {
    'party-name': !form.name.trim()
      ? 'Enter the party name'
      : matches.name
        ? 'A party with this name already exists'
        : null,
    'party-gstin':
      abroad && registered
        ? 'A customer outside India cannot have a GSTIN'
        : // A GSTIN saved before this check is left as it is.
          !registered
          ? form.gstType
            ? 'Enter the GSTIN'
            : null
          : form.gstin.trim().toUpperCase() === initial.gstin
            ? null
            : gstinError(form.gstin),
    'party-phone': phoneProblem(form.contactPhone),
    'party-state': !isValidStateCode(form.stateCode)
      ? 'Choose a state'
      : abroad && form.partyType !== 'customer'
        ? 'Only customers can be outside India'
        : null,
    'party-opening': canSetOpening
      ? amountProblem(openingAmount, 'an amount', false)
      : null,
    'party-addr1':
      needsAddress && !form.addressLine1.trim() ? 'Enter the address' : null,
    'party-city':
      needsAddress && !form.city.trim()
        ? abroad
          ? 'Enter the city and country'
          : 'Enter the city'
        : null,
    'party-pincode': abroad
      ? null
      : registered && !form.pincode.trim()
        ? 'Enter the PIN code'
        : form.pincode === initial.pincode
          ? null
          : pincodeProblem(form.pincode),
    'party-credit': amountProblem(form.creditLimit, 'an amount', false),
    'party-whatsapp': phoneProblem(form.whatsappNumber),
    'party-email': emailProblem(form.contactEmail),
    'party-pan': form.pan === initial.pan ? null : panProblem(form.pan),
  }
  const { error, validate } = useFormProblems(problems)
  const dirty =
    JSON.stringify(form) !== JSON.stringify(initial) ||
    Object.keys(opening).length > 0

  function changeGstin(value: string) {
    const next = value.toUpperCase()
    const result = validateGstin(next)
    if (!result.valid) {
      set({ gstin: next })
      return
    }
    set({
      gstin: next,
      stateCode: result.stateCode,
      pan: result.pan,
      gstType: form.gstType || 'regular',
    })
    if (!form.addressLine1.trim()) toggleSection('address')(true)
  }

  const gstType = abroad
    ? 'overseas'
    : form.gstType || (registered ? 'regular' : 'unregistered')

  function changeGstType(value: string) {
    // Back from outside India, the party is taken to be in our own state.
    const stateCode = abroad ? (company?.stateCode ?? '27') : form.stateCode
    if (value === 'overseas') {
      set({ gstin: '', gstType: '', stateCode: EXPORT_STATE_CODE })
      toggleSection('address')(true)
    } else if (value === 'unregistered') {
      set({ gstin: '', gstType: '', stateCode })
    } else {
      set({ gstType: value as PartyGstType, stateCode })
    }
  }

  // Saves the opening balance only when it changed, since it posts to the
  // books.
  async function saveOpeningBalance(partyId: string) {
    if (!companyId || !canSetOpening || Object.keys(opening).length === 0) {
      return
    }
    const next = Number(openingAmount) > 0 ? openingAmount.trim() : ''
    if (!next && !openingRecord) return
    await setOpeningBalance.mutateAsync({
      companyId,
      partyId,
      side: openingSide,
      amount: next,
      ...(openingDate ? { asOfDate: openingDate } : {}),
    })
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

    const receivableAccountId = ledgerBySystemKey.customer_receivable ?? null
    const payableAccountId = ledgerBySystemKey.supplier_payable ?? null
    const values = {
      companyId,
      name: form.name.trim(),
      partyType: form.partyType,
      gstin: form.gstin.trim() || null,
      stateCode: form.stateCode,
      creditLimit: form.creditLimit.trim() || null,
      paymentTermsDays: Number(
        form.paymentTermsDays || settings.defaultPaymentTermsDays,
      ),
      priceListId: form.priceListId || null,
      wholesalePrice:
        form.partyType !== 'supplier' && form.wholesalePrice,
      partyGroup: form.partyGroup,
      whatsappNumber: form.whatsappNumber.trim(),
      gstType: form.gstType,
      pan: form.pan.trim().toUpperCase(),
      addressLine1: form.addressLine1.trim(),
      addressLine2: form.addressLine2.trim(),
      city: form.city.trim(),
      pincode: form.pincode.trim(),
      contactPhone: form.contactPhone.trim(),
      contactEmail: form.contactEmail.trim(),
      billingAddress: '',
      shippingAddress: form.shipSameAsBilling
        ? ''
        : form.shippingAddress.trim(),
    }

    const existing = party ?? savedParty
    try {
      const saved = existing
        ? await updateParty.mutateAsync({ id: existing.id, ...values })
        : await createParty.mutateAsync({
            ...values,
            receivableAccountId:
              form.partyType === 'supplier' ? null : receivableAccountId,
            payableAccountId:
              form.partyType === 'customer' ? null : payableAccountId,
          })
      setSavedParty(saved)
      await queryClient.invalidateQueries({
        queryKey: trpc.parties.list.queryKey({ companyId }),
      })
      await saveOpeningBalance(saved.id)
      void queryClient.invalidateQueries({ queryKey: trpc.parties.pathKey() })
      toast.success(party ? 'Party updated.' : 'Party created.')
      if (!party) onCreated?.(saved)
      if (addAnother) onSavedAndNew()
      else onOpenChange(false)
    } catch (caught) {
      setFormError(getFormErrorMessage(caught))
    }
  }

  const termOptions: Array<{ value: string; label: string }> =
    paymentTermsOptions.map((term) => ({
      value: String(term.days),
      label: term.label,
    }))
  const termsValue =
    form.paymentTermsDays || String(settings.defaultPaymentTermsDays)
  if (!termOptions.some((option) => option.value === termsValue)) {
    termOptions.push({ value: termsValue, label: `${termsValue} days` })
  }
  const priceLists = priceListsQuery.data ?? []
  const states = form.partyType === 'customer' ? supplyStates : indianStates

  return (
    <FormDialog
      dirty={dirty}
      onOpenChange={onOpenChange}
      onSubmit={() => void submit(false)}
      onSubmitAndNew={party || onCreated ? undefined : () => void submit(true)}
      open={open}
      pending={pending}
      submitLabel="Save"
      title={party ? 'Edit party' : 'New party'}
      wide="xl"
    >
      <div className="grid gap-4 sm:grid-cols-2">
        {lockPartyType ? null : (
          <ChoiceToggle
            className="sm:col-span-2"
            label="Party type"
            onValueChange={(partyType) => set({ partyType })}
            options={typeOptions}
            value={form.partyType}
          />
        )}
        <TextField
          autoFocus
          error={error('party-name')}
          id="party-name"
          label="Name"
          maxLength={120}
          onValueChange={(name) => set({ name })}
          value={form.name}
        />
        <TextField
          error={error('party-phone')}
          hint={
            matches.phone ? (
              <AlreadyUsed>Phone also used by {matches.phone.name}</AlreadyUsed>
            ) : undefined
          }
          id="party-phone"
          inputMode="tel"
          label="Phone"
          onValueChange={(contactPhone) => set({ contactPhone })}
          type="tel"
          value={form.contactPhone}
        />
        <Field id="party-gst-type" label="GST registration">
          <OptionSelect
            id="party-gst-type"
            onValueChange={changeGstType}
            options={[
              { value: 'unregistered', label: 'Not registered' },
              { value: 'regular', label: 'Registered, regular' },
              { value: 'composition', label: 'Registered, composition' },
              ...(form.partyType === 'customer'
                ? [{ value: 'overseas', label: 'Outside India' }]
                : []),
            ]}
            value={gstType}
          />
        </Field>
        <TextField
          error={
            error('party-gstin') ??
            (form.gstin.trim().length >= 15
              ? (problems['party-gstin'] ?? undefined)
              : undefined)
          }
          hint={
            matches.gstin ? (
              <AlreadyUsed>GSTIN also used by {matches.gstin.name}</AlreadyUsed>
            ) : gstinResult.valid &&
              gstinResult.stateCode !== form.stateCode ? (
              <AlreadyUsed>
                This GSTIN is from {gstinResult.stateName}
              </AlreadyUsed>
            ) : undefined
          }
          id="party-gstin"
          inputClassName="font-mono uppercase placeholder:normal-case"
          label="GSTIN"
          onValueChange={changeGstin}
          placeholder={form.gstType ? undefined : 'Optional'}
          spellCheck={false}
          value={form.gstin}
        />
        <Field error={error('party-state')} id="party-state" label="State">
          <OptionSelect
            error={error('party-state')}
            id="party-state"
            onValueChange={(stateCode) => set({ stateCode })}
            options={states.map((state) => ({
              value: state.code,
              label: `${state.name} (${state.code})`,
            }))}
            placeholder="Choose state"
            value={form.stateCode}
          />
        </Field>
        {canSetOpening ? (
          <>
            <Field
              error={error('party-opening')}
              hint={
                openingRecord && openingLocked
                  ? 'Part of it is already settled'
                  : undefined
              }
              id="party-opening"
              label="Opening balance"
            >
              <div className="flex gap-2">
                <Input
                  autoComplete="off"
                  className="min-w-0 flex-1 font-mono tabular-nums"
                  disabled={openingLocked}
                  id="party-opening"
                  inputMode="decimal"
                  onChange={(event) =>
                    setOpening((current) => ({
                      ...current,
                      amount: event.target.value,
                    }))
                  }
                  placeholder="0.00"
                  value={openingAmount}
                  {...errorProps('party-opening', error('party-opening'))}
                />
                <ChoiceToggle
                  disabled={openingLocked}
                  label="Opening balance is"
                  onValueChange={(side) =>
                    setOpening((current) => ({ ...current, side }))
                  }
                  options={openingSideOptions}
                  value={openingSide}
                />
              </div>
            </Field>
            {Number(openingAmount) > 0 ? (
              <Field id="party-opening-date" label="As of">
                <DatePicker
                  disabled={openingLocked}
                  formatValue={formatMediumDate}
                  id="party-opening-date"
                  max={localCalendarDate()}
                  onChange={(asOfDate) =>
                    setOpening((current) => ({ ...current, asOfDate }))
                  }
                  value={openingDate || currentFinancialYearStart()}
                />
              </Field>
            ) : null}
          </>
        ) : null}
      </div>

      <FormSection
        filled={countFilled(
          form.addressLine1,
          form.addressLine2,
          form.city,
          form.pincode,
          form.shipSameAsBilling ? '' : form.shippingAddress,
        )}
        onOpenChange={toggleSection('address')}
        open={sections.address}
        title="Address"
      >
        <TextField
          className="sm:col-span-2"
          error={error('party-addr1')}
          id="party-addr1"
          label="Address line 1"
          onValueChange={(addressLine1) => set({ addressLine1 })}
          value={form.addressLine1}
        />
        <TextField
          className="sm:col-span-2"
          id="party-addr2"
          label="Address line 2"
          onValueChange={(addressLine2) => set({ addressLine2 })}
          value={form.addressLine2}
        />
        <TextField
          error={error('party-city')}
          id="party-city"
          label={abroad ? 'City and country' : 'City'}
          onValueChange={(city) => set({ city })}
          value={form.city}
        />
        <TextField
          error={error('party-pincode')}
          id="party-pincode"
          inputMode={abroad ? 'text' : 'numeric'}
          label={abroad ? 'Postal code' : 'PIN code'}
          onValueChange={(pincode) => set({ pincode })}
          value={form.pincode}
        />
        <div className="flex items-center gap-2 sm:col-span-2">
          <Checkbox
            checked={form.shipSameAsBilling}
            id="party-ship-same"
            onCheckedChange={(checked) =>
              set({ shipSameAsBilling: checked === true })
            }
          />
          <Label htmlFor="party-ship-same">Ship to the same address</Label>
        </div>
        {form.shipSameAsBilling ? null : (
          <Field
            className="sm:col-span-2"
            id="party-ship"
            label="Shipping address"
          >
            <Textarea
              id="party-ship"
              onChange={(event) => set({ shippingAddress: event.target.value })}
              rows={3}
              value={form.shippingAddress}
            />
          </Field>
        )}
      </FormSection>

      <FormSection
        filled={countFilled(form.creditLimit, form.paymentTermsDays)}
        onOpenChange={toggleSection('credit')}
        open={sections.credit}
        title="Credit and payment terms"
      >
        <MoneyField
          error={error('party-credit')}
          id="party-credit"
          label="Credit limit"
          onValueChange={(creditLimit) => set({ creditLimit })}
          placeholder="No limit"
          value={form.creditLimit}
        />
        <Field id="party-terms" label="Payment terms">
          <OptionSelect
            id="party-terms"
            onValueChange={(paymentTermsDays) => set({ paymentTermsDays })}
            options={termOptions}
            value={termsValue}
          />
        </Field>
      </FormSection>

      <FormSection
        filled={countFilled(
          form.whatsappNumber,
          form.contactEmail,
          form.pan,
          form.partyGroup,
          form.priceListId,
          form.wholesalePrice ? 'yes' : '',
        )}
        onOpenChange={toggleSection('more')}
        open={sections.more}
        title="More details"
      >
        <TextField
          error={error('party-whatsapp')}
          id="party-whatsapp"
          inputMode="tel"
          label="WhatsApp number"
          onValueChange={(whatsappNumber) => set({ whatsappNumber })}
          placeholder={form.contactPhone.trim() || 'Same as phone'}
          type="tel"
          value={form.whatsappNumber}
        />
        <TextField
          error={error('party-email')}
          id="party-email"
          label="Email"
          onValueChange={(contactEmail) => set({ contactEmail })}
          type="email"
          value={form.contactEmail}
        />
        <TextField
          error={error('party-pan')}
          id="party-pan"
          inputClassName="font-mono uppercase placeholder:normal-case"
          label="PAN"
          onValueChange={(pan) => set({ pan })}
          spellCheck={false}
          value={form.pan}
        />
        <GroupField
          allowNone
          groups={listPartyGroups(parties)}
          id="party-group"
          label="Party group"
          onValueChange={(partyGroup) => set({ partyGroup })}
          value={form.partyGroup}
        />
        {form.partyType !== 'supplier' && priceLists.length > 0 ? (
          <Field id="party-price-list" label="Price list">
            <OptionSelect
              id="party-price-list"
              onValueChange={(value) =>
                set({ priceListId: value === 'none' ? '' : value })
              }
              options={[
                { value: 'none', label: 'Item prices' },
                ...priceLists.map((list) => ({
                  value: list.id,
                  label: list.name,
                })),
              ]}
              value={form.priceListId || 'none'}
            />
          </Field>
        ) : null}
        {form.partyType !== 'supplier' ? (
          <div className="flex items-center gap-2 sm:col-span-2">
            <Checkbox
              checked={form.wholesalePrice}
              id="party-wholesale"
              onCheckedChange={(checked) =>
                set({ wholesalePrice: checked === true })
              }
            />
            <Label htmlFor="party-wholesale">Wholesale price</Label>
          </div>
        ) : null}
      </FormSection>

      {formError ? (
        <p className="text-sm text-destructive" role="alert">
          {savedParty && !party ? 'The party is saved. ' : ''}
          {formError}
        </p>
      ) : null}
    </FormDialog>
  )
}

/** Worth a look, but does not stop the save. */
function AlreadyUsed({ children }: { children: React.ReactNode }) {
  return (
    <span className="flex items-center gap-1.5 text-foreground">
      <TriangleAlertIcon className="size-3.5 shrink-0 text-warning" />
      {children}
    </span>
  )
}
