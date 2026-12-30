import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { UserPlusIcon, UserRoundIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#/components/ui/command.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

import type { PartyRecord } from '#/features/parties/party-service.ts'

type CounterCustomerDialogProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Customers to pick from, without the walk-in one. */
  customers: Array<PartyRecord>
  /** Null when this member may not add customers. */
  newCustomer: {
    companyId: string
    stateCode: string
    receivableAccountId: string
  } | null
  /** The bill is large enough to need the customer's address. */
  needsAddress: boolean
  onSelect: (customer: PartyRecord | null) => void
}

/** Picks the customer of a counter bill by name or phone, or adds one. */
export function CounterCustomerDialog({
  open,
  onOpenChange,
  customers,
  newCustomer,
  needsAddress,
  onSelect,
}: CounterCustomerDialogProps) {
  const [query, setQuery] = React.useState('')
  const [adding, setAdding] = React.useState<string | null>(null)

  function choose(customer: PartyRecord | null) {
    onSelect(customer)
    setQuery('')
    onOpenChange(false)
  }

  return (
    <>
      <CommandDialog
        description="Search by name or phone"
        onOpenChange={onOpenChange}
        open={open}
        title="Customer"
      >
        <CommandInput
          onValueChange={setQuery}
          placeholder="Search by name or phone"
          value={query}
        />
        <CommandList>
          <CommandEmpty>No customer found.</CommandEmpty>
          <CommandGroup>
            <CommandItem onSelect={() => choose(null)} value="Walk-in customer">
              <UserRoundIcon />
              Walk-in customer
            </CommandItem>
            {customers.map((customer) => (
              <CommandItem
                key={customer.id}
                onSelect={() => choose(customer)}
                value={`${customer.name} ${customer.contactPhone ?? ''} ${customer.id}`}
              >
                <span className="min-w-0 flex-1 truncate">{customer.name}</span>
                <span className="text-muted-foreground tabular-nums">
                  {customer.contactPhone}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
          {newCustomer ? (
            <CommandGroup forceMount>
              <CommandItem
                forceMount
                onSelect={() => {
                  setAdding(query.trim())
                  onOpenChange(false)
                }}
                value="add-new-customer"
              >
                <UserPlusIcon />
                <span className="truncate">
                  {query.trim()
                    ? `Add “${query.trim()}” as a new customer`
                    : 'Add new customer'}
                </span>
              </CommandItem>
            </CommandGroup>
          ) : null}
        </CommandList>
      </CommandDialog>
      {adding !== null && newCustomer ? (
        <QuickCustomerDialog
          company={newCustomer}
          onClose={() => setAdding(null)}
          onCreated={(customer) => {
            setAdding(null)
            choose(customer)
          }}
          needsAddress={needsAddress}
          typed={adding}
        />
      ) : null}
    </>
  )
}

function QuickCustomerDialog({
  company,
  needsAddress,
  typed,
  onCreated,
  onClose,
}: {
  company: NonNullable<CounterCustomerDialogProps['newCustomer']>
  needsAddress: boolean
  /** What was searched for: a phone number or a name. */
  typed: string
  onCreated: (customer: PartyRecord) => void
  onClose: () => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const typedPhone = /^[\d\s+-]{6,}$/.test(typed)
  const [name, setName] = React.useState(typedPhone ? '' : typed)
  const [phone, setPhone] = React.useState(typedPhone ? typed : '')
  const [address, setAddress] = React.useState('')
  const [errors, setErrors] = React.useState<{
    name?: string
    phone?: string
    address?: string
    form?: string
  }>({})
  const [submitted, setSubmitted] = React.useState(false)
  const createParty = useMutation(trpc.parties.create.mutationOptions())

  function validate(nextName: string, nextPhone: string, nextAddress: string) {
    const digits = nextPhone.replace(/\D/g, '')
    return {
      name: nextName.trim() ? undefined : 'Enter the customer’s name.',
      phone:
        digits === '' || digits.length === 10 || /^91\d{10}$/.test(digits)
          ? undefined
          : 'Enter a 10-digit phone number.',
      address:
        needsAddress && !nextAddress.trim()
          ? 'Bills above ₹50,000 need an address.'
          : undefined,
    }
  }

  function change(nextName: string, nextPhone: string, nextAddress: string) {
    setName(nextName)
    setPhone(nextPhone)
    setAddress(nextAddress)
    if (submitted) setErrors(validate(nextName, nextPhone, nextAddress))
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    event.stopPropagation()
    setSubmitted(true)
    const found = validate(name, phone, address)
    setErrors(found)
    const wrong = (['name', 'phone', 'address'] as const).find(
      (field) => found[field],
    )
    if (wrong) {
      document.getElementById(`counter-customer-${wrong}`)?.focus()
      return
    }
    if (createParty.isPending) return
    try {
      const customer = await createParty.mutateAsync({
        companyId: company.companyId,
        name: name.trim(),
        partyType: 'customer',
        gstin: null,
        stateCode: company.stateCode,
        creditLimit: null,
        paymentTermsDays: 0,
        receivableAccountId: company.receivableAccountId,
        payableAccountId: null,
        contactPhone: phone.trim(),
        addressLine1: address.trim(),
      })
      await queryClient.invalidateQueries({
        queryKey: trpc.parties.list.queryKey({ companyId: company.companyId }),
      })
      onCreated(customer)
    } catch (error) {
      setErrors({ form: getFormErrorMessage(error, 'Could not add customer.') })
    }
  }

  return (
    <Dialog onOpenChange={(next) => !next && onClose()} open>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>New customer</DialogTitle>
          <DialogDescription className="sr-only">
            Name, phone and address
          </DialogDescription>
        </DialogHeader>
        <form
          className="flex flex-col gap-3"
          noValidate
          onSubmit={(event) => void handleSubmit(event)}
        >
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="counter-customer-name">Name</Label>
            <Input
              aria-describedby={
                errors.name ? 'counter-customer-name-error' : undefined
              }
              aria-invalid={errors.name ? true : undefined}
              autoFocus={!name}
              id="counter-customer-name"
              onChange={(event) => change(event.target.value, phone, address)}
              value={name}
            />
            {errors.name ? (
              <p
                className="text-xs text-destructive"
                id="counter-customer-name-error"
              >
                {errors.name}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="counter-customer-phone">Phone (optional)</Label>
            <Input
              aria-describedby={
                errors.phone ? 'counter-customer-phone-error' : undefined
              }
              aria-invalid={errors.phone ? true : undefined}
              autoFocus={Boolean(name)}
              id="counter-customer-phone"
              inputMode="tel"
              onChange={(event) => change(name, event.target.value, address)}
              type="tel"
              value={phone}
            />
            {errors.phone ? (
              <p
                className="text-xs text-destructive"
                id="counter-customer-phone-error"
              >
                {errors.phone}
              </p>
            ) : null}
          </div>
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="counter-customer-address">
              {needsAddress ? 'Address' : 'Address (optional)'}
            </Label>
            <Input
              aria-describedby={
                errors.address ? 'counter-customer-address-error' : undefined
              }
              aria-invalid={errors.address ? true : undefined}
              id="counter-customer-address"
              onChange={(event) => change(name, phone, event.target.value)}
              value={address}
            />
            {errors.address ? (
              <p
                className="text-xs text-destructive"
                id="counter-customer-address-error"
              >
                {errors.address}
              </p>
            ) : null}
          </div>
          {errors.form ? (
            <p className="text-xs text-destructive" role="alert">
              {errors.form}
            </p>
          ) : null}
          <DialogFooter>
            <Button onClick={onClose} type="button" variant="outline">
              Cancel
            </Button>
            <Button disabled={createParty.isPending} type="submit">
              {createParty.isPending ? 'Saving…' : 'Save customer'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
