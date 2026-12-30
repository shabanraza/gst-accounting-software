import * as React from 'react'
import { skipToken, useQuery, useQueryClient } from '@tanstack/react-query'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog.tsx'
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
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { CashBankAccountView } from '#/features/banking/cash-bank-service.ts'

/** Problems by field id; the first one listed is focused on save. */
export type FormProblems = Record<string, string | null | false | undefined>

/**
 * Checks a form when it is saved, then keeps the messages up to date while
 * the fields are corrected.
 */
export function useFormProblems(problems: FormProblems) {
  const [submitted, setSubmitted] = React.useState(false)
  return {
    error: (id: string) => (submitted && problems[id]) || undefined,
    validate() {
      setSubmitted(true)
      const first = Object.keys(problems).find((id) => problems[id])
      if (!first) return true
      document.getElementById(first)?.focus()
      return false
    },
    reset: () => setSubmitted(false),
  }
}

export function amountProblem(value: string, label: string, required = true) {
  const text = value.trim()
  if (!text) return required ? `Enter ${label}` : null
  if (!/^\d{1,12}(\.\d{1,2})?$/.test(text)) {
    return 'Use numbers only, like 1500 or 1500.50'
  }
  return required && Number(text) === 0 ? 'Must be more than zero' : null
}

export function errorProps(id: string, error?: string) {
  return error
    ? ({ 'aria-invalid': true, 'aria-describedby': `${id}-error` } as const)
    : {}
}

export function Field({
  id,
  label,
  error,
  hint,
  className,
  children,
}: {
  id: string
  label: string
  error?: string
  hint?: React.ReactNode
  className?: string
  children: React.ReactNode
}) {
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <Label htmlFor={id}>{label}</Label>
      {children}
      {error ? (
        <p className="text-sm text-destructive" id={`${id}-error`} role="alert">
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground tabular-nums">{hint}</p>
      ) : null}
    </div>
  )
}

export function TextField({
  id,
  label,
  error,
  hint,
  className,
  inputClassName,
  value,
  onValueChange,
  ...input
}: {
  id: string
  label: string
  error?: string
  hint?: React.ReactNode
  inputClassName?: string
  value: string
  onValueChange: (value: string) => void
} & Omit<React.ComponentProps<typeof Input>, 'value' | 'id'>) {
  return (
    <Field
      className={className}
      error={error}
      hint={hint}
      id={id}
      label={label}
    >
      <Input
        autoComplete="off"
        className={inputClassName}
        id={id}
        onChange={(event) => onValueChange(event.target.value)}
        value={value}
        {...errorProps(id, error)}
        {...input}
      />
    </Field>
  )
}

export function MoneyField(
  props: Omit<React.ComponentProps<typeof TextField>, 'inputClassName'>,
) {
  return (
    <TextField
      inputClassName="font-mono tabular-nums"
      inputMode="decimal"
      placeholder="0.00"
      {...props}
    />
  )
}

export function OptionSelect({
  id,
  value,
  onValueChange,
  options,
  placeholder,
  error,
}: {
  id: string
  value: string
  onValueChange: (value: string) => void
  options: Array<{ value: string; label: string }>
  placeholder?: string
  error?: string
}) {
  return (
    <Select
      // The control reports '' when its options change; that is not a choice.
      onValueChange={(next) => {
        if (next) onValueChange(next)
      }}
      value={value}
    >
      <SelectTrigger className="w-full" id={id} {...errorProps(id, error)}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {options.map((option) => (
            <SelectItem key={option.value} value={option.value}>
              {option.label}
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}

/** Picks cash or a bank account and shows what is in it. */
export function AccountField({
  id,
  label,
  value,
  onValueChange,
  accounts,
  error,
  className,
}: {
  id: string
  label: string
  value: string
  onValueChange: (value: string) => void
  accounts: Array<CashBankAccountView>
  error?: string
  className?: string
}) {
  const selected = accounts.find((row) => row.ledgerAccountId === value)
  return (
    <Field
      className={className}
      error={error}
      hint={selected ? `Balance ${formatInr(selected.balance)}` : undefined}
      id={id}
      label={label}
    >
      <OptionSelect
        error={error}
        id={id}
        onValueChange={onValueChange}
        options={accounts.map((row) => ({
          value: row.ledgerAccountId,
          label: row.name,
        }))}
        placeholder="Choose account"
        value={value}
      />
    </Field>
  )
}

/**
 * A form in a dialog: guards against saving twice and asks before throwing
 * away what was typed.
 */
export function FormDialog({
  open,
  onOpenChange,
  title,
  submitLabel,
  pending,
  dirty,
  onSubmit,
  onSubmitAndNew,
  wide,
  children,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  submitLabel: string
  pending: boolean
  dirty: boolean
  onSubmit: () => void
  /** Adds "Save & new": saves and leaves a blank form open. */
  onSubmitAndNew?: () => void
  /** `xl` is for forms with two columns. */
  wide?: boolean | 'xl'
  children: React.ReactNode
}) {
  const [confirming, setConfirming] = React.useState(false)
  function requestClose(next: boolean) {
    if (next || pending) return
    if (dirty) setConfirming(true)
    else onOpenChange(false)
  }
  return (
    <>
      <Dialog onOpenChange={requestClose} open={open}>
        <DialogContent
          aria-describedby={undefined}
          className={cn(
            'max-h-[calc(100dvh-2rem)] overflow-y-auto',
            wide === 'xl'
              ? 'sm:max-w-2xl'
              : wide
                ? 'sm:max-w-lg'
                : 'sm:max-w-md',
          )}
          onEscapeKeyDown={(event) => {
            // Escape leaves a name being added in place, not the whole form.
            if ((event.target as Element | null)?.closest('[data-inline-add]'))
              event.preventDefault()
          }}
        >
          <DialogHeader>
            <DialogTitle>{title}</DialogTitle>
          </DialogHeader>
          <form
            className="flex flex-col gap-4"
            noValidate
            onSubmit={(event) => {
              event.preventDefault()
              // A dialog inside a page form must not submit that form too.
              event.stopPropagation()
              if (!pending) onSubmit()
            }}
          >
            {children}
            <DialogFooter>
              <Button
                disabled={pending}
                onClick={() => requestClose(false)}
                type="button"
                variant="outline"
              >
                Cancel
              </Button>
              {onSubmitAndNew ? (
                <Button
                  disabled={pending}
                  onClick={onSubmitAndNew}
                  type="button"
                  variant="outline"
                >
                  Save & new
                </Button>
              ) : null}
              <Button disabled={pending} type="submit">
                {pending ? 'Saving…' : submitLabel}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
      <ConfirmDialog
        cancelLabel="Keep editing"
        confirmLabel="Discard"
        description="What you typed has not been saved."
        onConfirm={() => onOpenChange(false)}
        onOpenChange={setConfirming}
        open={confirming}
        title="Discard changes?"
      />
    </>
  )
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = 'Keep it',
  onConfirm,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description: string
  confirmLabel: string
  cancelLabel?: string
  onConfirm: () => void
}) {
  return (
    <AlertDialog onOpenChange={onOpenChange} open={open}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel>{cancelLabel}</AlertDialogCancel>
          <AlertDialogAction onClick={onConfirm} variant="destructive">
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  )
}

export function useCashBankAccounts(enabled = true) {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  return useQuery(
    trpc.cashBank.accounts.queryOptions(
      enabled && companyId && isReady ? { companyId } : skipToken,
    ),
  )
}

/** Reloads everything a cash or bank posting can change. */
export function useRefreshCashBank() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  return () =>
    Promise.all(
      [
        trpc.cashBank.pathKey(),
        trpc.payments.pathKey(),
        trpc.expenses.pathKey(),
        trpc.accounting.pathKey(),
        trpc.reports.pathKey(),
        trpc.dashboard.pathKey(),
      ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
    )
}
