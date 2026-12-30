import * as React from 'react'
import { useMutation } from '@tanstack/react-query'
import Decimal from 'decimal.js'
import { ArrowLeftRightIcon, ChevronDownIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import { Checkbox } from '#/components/ui/checkbox.tsx'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import { Label } from '#/components/ui/label.tsx'
import { Tabs, TabsList, TabsTrigger } from '#/components/ui/tabs.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  ADJUSTMENT_REASONS,
  isValidAccountNumber,
  isValidIfsc,
} from '#/features/banking/cash-bank-service.ts'
import {
  AccountField,
  Field,
  FormDialog,
  MoneyField,
  OptionSelect,
  TextField,
  amountProblem,
  useCashBankAccounts,
  useFormProblems,
  useRefreshCashBank,
} from '#/features/banking/components/cash-bank-form.tsx'
import { isValidUpiId } from '#/features/documents/upi-payment.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { CashBankAccountView } from '#/features/banking/cash-bank-service.ts'

type DialogProps = { onClose: () => void }

export type EditableBankAccount = CashBankAccountView & {
  printOnInvoice: boolean
}

/** Mount to open; unmount to close. That way every opening starts fresh. */
export function BankAccountDialog({
  account,
  onClose,
  onSaved,
}: DialogProps & {
  account?: EditableBankAccount
  onSaved?: (ledgerAccountId: string) => void
}) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId, capabilities, refresh: refreshWorkspace } = useWorkspace()
  const canPrint = capabilities.includes('manage_company')
  const initial = {
    name: account?.name ?? '',
    openingBalance:
      account && Number(account.openingBalance) !== 0
        ? new Decimal(account.openingBalance).abs().toFixed(2)
        : '',
    overdrawn: Number(account?.openingBalance ?? 0) < 0,
    openingDate: account?.openingDate ?? localCalendarDate(),
    accountNumber: account?.accountNumber ?? '',
    ifsc: account?.ifsc ?? '',
    upiId: account?.upiId ?? '',
    printOnInvoice: account?.printOnInvoice ?? false,
  }
  const [form, setForm] = React.useState(initial)
  const set = (patch: Partial<typeof initial>) =>
    setForm((current) => ({ ...current, ...patch }))
  const accountNumber = form.accountNumber.replace(/\s/g, '')
  const problems = useFormProblems({
    'bank-name': !form.name.trim() && 'Enter a name, like HDFC Current',
    'bank-opening': amountProblem(form.openingBalance, 'the balance', false),
    'bank-number':
      accountNumber &&
      !isValidAccountNumber(accountNumber) &&
      'Use 6 to 20 letters or digits',
    'bank-ifsc':
      form.ifsc.trim() &&
      !isValidIfsc(form.ifsc.trim().toUpperCase()) &&
      'IFSC has 11 characters, like HDFC0001234',
    'bank-upi':
      form.upiId.trim() &&
      !isValidUpiId(form.upiId.trim()) &&
      'UPI ID looks like yourshop@okhdfc',
    'bank-print':
      form.printOnInvoice &&
      !accountNumber &&
      !form.upiId.trim() &&
      'Add the account number or UPI ID to print',
  })
  const save = useMutation(trpc.cashBank.saveBankAccount.mutationOptions())

  async function submit() {
    if (!companyId || !problems.validate()) return
    try {
      const saved = await save.mutateAsync({
        companyId,
        ledgerAccountId: account?.ledgerAccountId,
        name: form.name,
        openingBalance: form.openingBalance.trim(),
        overdrawn: form.overdrawn,
        openingDate: form.openingDate,
        accountNumber: form.accountNumber,
        ifsc: form.ifsc,
        upiId: form.upiId,
        printOnInvoice: canPrint ? form.printOnInvoice : undefined,
      })
      await refresh()
      if (form.printOnInvoice !== initial.printOnInvoice) {
        await refreshWorkspace()
      }
      toast.success(account ? 'Bank account saved' : `${saved.name} added`)
      onSaved?.(saved.ledgerAccountId)
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save the bank account')
    }
  }

  return (
    <FormDialog
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      onOpenChange={onClose}
      onSubmit={submit}
      open
      pending={save.isPending}
      submitLabel="Save"
      title={account ? 'Edit bank account' : 'Add bank account'}
      wide
    >
      <TextField
        autoFocus
        error={problems.error('bank-name')}
        id="bank-name"
        label="Account name"
        maxLength={80}
        onValueChange={(name) => set({ name })}
        value={form.name}
      />
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          error={problems.error('bank-opening')}
          id="bank-opening"
          label="Opening balance"
          onValueChange={(openingBalance) => set({ openingBalance })}
          value={form.openingBalance}
        />
        <Field id="bank-opening-date" label="As of">
          <DatePicker
            id="bank-opening-date"
            onChange={(openingDate) => set({ openingDate })}
            required
            value={form.openingDate}
          />
        </Field>
        {Number(form.openingBalance) > 0 ? (
          <div className="flex items-center gap-2 sm:col-span-2">
            <Checkbox
              checked={form.overdrawn}
              id="bank-overdrawn"
              onCheckedChange={(value) => set({ overdrawn: value === true })}
            />
            <Label className="font-normal" htmlFor="bank-overdrawn">
              Overdrawn (you owe the bank)
            </Label>
          </div>
        ) : null}
        <TextField
          error={problems.error('bank-number')}
          id="bank-number"
          inputClassName="font-mono"
          label="Account number"
          maxLength={30}
          onValueChange={(value) => set({ accountNumber: value })}
          value={form.accountNumber}
        />
        <TextField
          error={problems.error('bank-ifsc')}
          id="bank-ifsc"
          inputClassName="font-mono uppercase"
          label="IFSC"
          maxLength={11}
          onValueChange={(ifsc) => set({ ifsc: ifsc.toUpperCase() })}
          value={form.ifsc}
        />
        <TextField
          className="sm:col-span-2"
          error={problems.error('bank-upi')}
          id="bank-upi"
          label="UPI ID"
          maxLength={330}
          onValueChange={(upiId) => set({ upiId })}
          value={form.upiId}
        />
      </div>
      {canPrint ? (
        <div className="flex flex-col gap-1.5">
          <div className="flex items-center gap-2">
            <Checkbox
              checked={form.printOnInvoice}
              id="bank-print"
              onCheckedChange={(value) =>
                set({ printOnInvoice: value === true })
              }
            />
            <Label className="font-normal" htmlFor="bank-print">
              Print on invoices
            </Label>
          </div>
          {problems.error('bank-print') ? (
            <p className="text-sm text-destructive" role="alert">
              {problems.error('bank-print')}
            </p>
          ) : null}
        </div>
      ) : null}
    </FormDialog>
  )
}

export function TransferDialog({
  fromAccountId,
  onClose,
}: DialogProps & { fromAccountId?: string }) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId } = useWorkspace()
  const accounts = useCashBankAccounts().data ?? []
  const [from, setFrom] = React.useState(fromAccountId ?? '')
  const [to, setTo] = React.useState('')
  const [amount, setAmount] = React.useState('')
  const [date, setDate] = React.useState(localCalendarDate)
  const [note, setNote] = React.useState('')
  // With only cash and one bank there is nothing to choose.
  const others = accounts.filter((row) => row.ledgerAccountId !== from)
  const target = to || (others.length === 1 ? others[0].ledgerAccountId : '')
  const problems = useFormProblems({
    'transfer-from': !from && 'Choose where the money left',
    'transfer-to': !target
      ? 'Choose where the money went'
      : target === from && 'Choose a different account',
    'transfer-amount': amountProblem(amount, 'the amount'),
  })
  const save = useMutation(trpc.cashBank.transfer.mutationOptions())

  async function submit() {
    if (!companyId || !problems.validate()) return
    try {
      await save.mutateAsync({
        companyId,
        fromAccountId: from,
        toAccountId: target,
        amount: amount.trim(),
        entryDate: date,
        narration: note,
      })
      await refresh()
      toast.success(`${formatInr(amount)} transferred`)
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save the transfer')
    }
  }

  return (
    <FormDialog
      dirty={Boolean(amount || note)}
      onOpenChange={onClose}
      onSubmit={submit}
      open
      pending={save.isPending}
      submitLabel="Save transfer"
      title="Transfer money"
      wide
    >
      <div className="grid gap-4 sm:grid-cols-[1fr_auto_1fr]">
        <AccountField
          accounts={accounts}
          error={problems.error('transfer-from')}
          id="transfer-from"
          label="From"
          onValueChange={setFrom}
          value={from}
        />
        <Button
          aria-label="Swap accounts"
          className="justify-self-center sm:mt-6"
          onClick={() => {
            setFrom(target)
            setTo(from)
          }}
          size="icon-sm"
          type="button"
          variant="ghost"
        >
          <ArrowLeftRightIcon />
        </Button>
        <AccountField
          accounts={accounts}
          error={problems.error('transfer-to')}
          id="transfer-to"
          label="To"
          onValueChange={setTo}
          value={target}
        />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          autoFocus
          error={problems.error('transfer-amount')}
          id="transfer-amount"
          label="Amount"
          onValueChange={setAmount}
          value={amount}
        />
        <Field id="transfer-date" label="Date">
          <DatePicker
            id="transfer-date"
            onChange={setDate}
            required
            value={date}
          />
        </Field>
      </div>
      <TextField
        id="transfer-note"
        label="Note"
        maxLength={500}
        onValueChange={setNote}
        value={note}
      />
    </FormDialog>
  )
}

export function AdjustBalanceDialog({
  account,
  onClose,
}: DialogProps & { account: CashBankAccountView }) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId } = useWorkspace()
  const isCash = account.type === 'cash'
  const [direction, setDirection] = React.useState<'add' | 'reduce'>('add')
  const [amount, setAmount] = React.useState('')
  const [reason, setReason] = React.useState<string>('owner_capital')
  const [date, setDate] = React.useState(localCalendarDate)
  const [note, setNote] = React.useState('')
  const amountError = amountProblem(amount, 'the amount')
  const problems = useFormProblems({ 'adjust-amount': amountError })
  const save = useMutation(trpc.cashBank.adjust.mutationOptions())
  const after = amountError
    ? account.balance
    : new Decimal(account.balance)
        .plus(direction === 'add' ? amount.trim() : `-${amount.trim()}`)
        .toFixed(2)

  async function submit() {
    if (!companyId || !problems.validate()) return
    try {
      await save.mutateAsync({
        companyId,
        accountId: account.ledgerAccountId,
        direction,
        reason,
        amount: amount.trim(),
        entryDate: date,
        narration: note,
      })
      await refresh()
      toast.success(`${account.name} is now ${formatInr(after)}`)
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save the adjustment')
    }
  }

  return (
    <FormDialog
      dirty={Boolean(amount || note)}
      onOpenChange={onClose}
      onSubmit={submit}
      open
      pending={save.isPending}
      submitLabel="Save"
      title={isCash ? 'Adjust cash' : `Adjust ${account.name}`}
    >
      <Tabs
        onValueChange={(value) => {
          const next = value as 'add' | 'reduce'
          setDirection(next)
          setReason(next === 'add' ? 'owner_capital' : 'owner_drawings')
        }}
        value={direction}
      >
        <TabsList className="w-full">
          <TabsTrigger value="add">{isCash ? 'Add cash' : 'Add'}</TabsTrigger>
          <TabsTrigger value="reduce">
            {isCash ? 'Reduce cash' : 'Reduce'}
          </TabsTrigger>
        </TabsList>
      </Tabs>
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          autoFocus
          error={problems.error('adjust-amount')}
          hint={`Balance after ${formatInr(after)}`}
          id="adjust-amount"
          label="Amount"
          onValueChange={setAmount}
          value={amount}
        />
        <Field id="adjust-date" label="Date">
          <DatePicker
            id="adjust-date"
            onChange={setDate}
            required
            value={date}
          />
        </Field>
      </div>
      <Field id="adjust-reason" label="Reason">
        <OptionSelect
          id="adjust-reason"
          onValueChange={setReason}
          options={Object.entries(ADJUSTMENT_REASONS[direction]).map(
            ([value, label]) => ({ value, label }),
          )}
          value={reason}
        />
      </Field>
      <TextField
        id="adjust-note"
        label="Note"
        maxLength={500}
        onValueChange={setNote}
        value={note}
      />
    </FormDialog>
  )
}

export type ChequeToClear = {
  id: string
  kind: 'receipt' | 'payment'
  amount: string
  voucherDate: string
}

export function ClearChequeDialog({
  cheque,
  onClose,
}: DialogProps & { cheque: ChequeToClear }) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId } = useWorkspace()
  const accounts = useCashBankAccounts().data ?? []
  const received = cheque.kind === 'receipt'
  const [picked, setPicked] = React.useState('')
  const today = localCalendarDate()
  const [date, setDate] = React.useState(
    today < cheque.voucherDate ? cheque.voucherDate : today,
  )
  const banks = accounts.filter((row) => row.type === 'bank')
  const accountId = picked || (banks.at(0)?.ledgerAccountId ?? '')
  const problems = useFormProblems({
    'cheque-account': !accountId && 'Choose an account',
    'cheque-date':
      date < cheque.voucherDate && 'Date is before the cheque was recorded',
  })
  const save = useMutation(trpc.payments.clearCheque.mutationOptions())

  async function submit() {
    if (!companyId || !problems.validate()) return
    try {
      await save.mutateAsync({
        companyId,
        id: cheque.id,
        accountId,
        clearedDate: date,
      })
      await refresh()
      toast.success(received ? 'Cheque deposited' : 'Cheque cleared')
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not update the cheque')
    }
  }

  return (
    <FormDialog
      dirty={false}
      onOpenChange={onClose}
      onSubmit={submit}
      open
      pending={save.isPending}
      submitLabel={received ? 'Deposit' : 'Mark cleared'}
      title={`${received ? 'Deposit' : 'Clear'} cheque of ${formatInr(cheque.amount)}`}
    >
      <AccountField
        accounts={accounts}
        error={problems.error('cheque-account')}
        id="cheque-account"
        label={received ? 'Deposit to' : 'Paid from'}
        onValueChange={setPicked}
        value={accountId}
      />
      <Field
        error={problems.error('cheque-date')}
        id="cheque-date"
        label={received ? 'Deposit date' : 'Cleared on'}
      >
        <DatePicker
          id="cheque-date"
          min={cheque.voucherDate}
          onChange={setDate}
          required
          value={date}
        />
      </Field>
    </FormDialog>
  )
}

const ALREADY_RUNNING = 'running'

export type EditableLoan = {
  id: string
  name: string
  lender: string
  accountNumber: string
  description: string
  interestRate: string
  termMonths: number | null
}

export function LoanDialog({
  loan,
  onClose,
}: DialogProps & { loan?: EditableLoan }) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId } = useWorkspace()
  const accounts = useCashBankAccounts().data ?? []
  const initial = {
    name: loan?.name ?? '',
    lender: loan?.lender ?? '',
    accountNumber: loan?.accountNumber ?? '',
    description: loan?.description ?? '',
    interestRate: loan?.interestRate ?? '',
    termMonths: loan?.termMonths ? String(loan.termMonths) : '',
    amount: '',
    date: localCalendarDate(),
    receivedInto: '',
    fee: '',
    feeFrom: '',
  }
  const [form, setForm] = React.useState(initial)
  const [more, setMore] = React.useState(
    Boolean(loan?.accountNumber || loan?.description),
  )
  const set = (patch: Partial<typeof initial>) =>
    setForm((current) => ({ ...current, ...patch }))
  const hasFee = Number(form.fee) > 0
  const feeFrom =
    form.feeFrom ||
    (form.receivedInto !== ALREADY_RUNNING ? form.receivedInto : '')
  const rate = form.interestRate.trim()
  const term = form.termMonths.trim()
  const problems = useFormProblems({
    'loan-name': !form.name.trim() && 'Enter a name, like Shop loan',
    ...(loan
      ? {}
      : {
          'loan-amount': amountProblem(form.amount, 'the amount you owe'),
          'loan-received':
            !form.receivedInto && 'Choose where the money was received',
        }),
    'loan-rate':
      rate &&
      (!/^\d{1,3}(\.\d{1,2})?$/.test(rate) || Number(rate) > 100) &&
      'Enter a percentage from 0 to 100',
    'loan-term':
      term &&
      (!/^\d{1,3}$/.test(term) || Number(term) < 1 || Number(term) > 600) &&
      'Enter the number of months, 1 to 600',
    'loan-fee': !loan && amountProblem(form.fee, 'the fee', false),
    'loan-fee-from':
      !loan && hasFee && !feeFrom && 'Choose where the fee was paid from',
  })
  const create = useMutation(trpc.cashBank.createLoan.mutationOptions())
  const update = useMutation(trpc.cashBank.updateLoan.mutationOptions())

  async function submit() {
    if (!companyId || !problems.validate()) return
    const details = {
      companyId,
      name: form.name,
      lender: form.lender,
      accountNumber: form.accountNumber,
      description: form.description,
      interestRate: rate,
      termMonths: term ? Number(term) : null,
    }
    try {
      if (loan) await update.mutateAsync({ ...details, loanId: loan.id })
      else {
        await create.mutateAsync({
          ...details,
          openingBalance: form.amount.trim(),
          openingDate: form.date,
          receivedIntoAccountId:
            form.receivedInto === ALREADY_RUNNING
              ? undefined
              : form.receivedInto,
          processingFee: form.fee.trim(),
          feePaidFromAccountId: hasFee ? feeFrom : undefined,
        })
      }
      await refresh()
      toast.success(loan ? 'Loan saved' : `${form.name.trim()} added`)
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save the loan')
    }
  }

  return (
    <FormDialog
      dirty={JSON.stringify(form) !== JSON.stringify(initial)}
      onOpenChange={onClose}
      onSubmit={submit}
      open
      pending={create.isPending || update.isPending}
      submitLabel="Save"
      title={loan ? 'Edit loan' : 'Add loan'}
      wide
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <TextField
          autoFocus
          error={problems.error('loan-name')}
          id="loan-name"
          label="Loan name"
          maxLength={80}
          onValueChange={(name) => set({ name })}
          value={form.name}
        />
        <TextField
          id="loan-lender"
          label="Bank or lender"
          maxLength={200}
          onValueChange={(lender) => set({ lender })}
          value={form.lender}
        />
        {loan ? null : (
          <>
            <MoneyField
              error={problems.error('loan-amount')}
              id="loan-amount"
              label="Amount owed"
              onValueChange={(amount) => set({ amount })}
              value={form.amount}
            />
            <Field id="loan-date" label="As of">
              <DatePicker
                id="loan-date"
                onChange={(date) => set({ date })}
                required
                value={form.date}
              />
            </Field>
            <Field
              className="sm:col-span-2"
              error={problems.error('loan-received')}
              id="loan-received"
              label="Money received in"
            >
              <OptionSelect
                error={problems.error('loan-received')}
                id="loan-received"
                onValueChange={(receivedInto) => set({ receivedInto })}
                options={[
                  ...accounts.map((row) => ({
                    value: row.ledgerAccountId,
                    label: row.name,
                  })),
                  {
                    value: ALREADY_RUNNING,
                    label: 'Older loan, money received earlier',
                  },
                ]}
                placeholder="Choose account"
                value={form.receivedInto}
              />
            </Field>
          </>
        )}
        <TextField
          error={problems.error('loan-rate')}
          id="loan-rate"
          inputClassName="font-mono tabular-nums"
          inputMode="decimal"
          label="Interest rate (% a year)"
          onValueChange={(interestRate) => set({ interestRate })}
          value={form.interestRate}
        />
        <TextField
          error={problems.error('loan-term')}
          id="loan-term"
          inputClassName="font-mono tabular-nums"
          inputMode="numeric"
          label="Term (months)"
          onValueChange={(termMonths) => set({ termMonths })}
          value={form.termMonths}
        />
        {loan ? null : (
          <>
            <MoneyField
              error={problems.error('loan-fee')}
              id="loan-fee"
              label="Processing fee"
              onValueChange={(fee) => set({ fee })}
              value={form.fee}
            />
            {hasFee ? (
              <AccountField
                accounts={accounts}
                error={problems.error('loan-fee-from')}
                id="loan-fee-from"
                label="Fee paid from"
                onValueChange={(value) => set({ feeFrom: value })}
                value={feeFrom}
              />
            ) : null}
          </>
        )}
      </div>
      <Collapsible onOpenChange={setMore} open={more}>
        <CollapsibleTrigger asChild>
          <Button
            className="group -ml-2"
            size="sm"
            type="button"
            variant="ghost"
          >
            <ChevronDownIcon
              className="transition-transform group-data-[state=open]:rotate-180"
              data-icon="inline-start"
            />
            More details
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="grid gap-4 pt-3 sm:grid-cols-2">
          <TextField
            id="loan-number"
            label="Loan account number"
            maxLength={200}
            onValueChange={(accountNumber) => set({ accountNumber })}
            value={form.accountNumber}
          />
          <TextField
            id="loan-description"
            label="Note"
            maxLength={500}
            onValueChange={(description) => set({ description })}
            value={form.description}
          />
        </CollapsibleContent>
      </Collapsible>
    </FormDialog>
  )
}

export type LoanEntryMode = 'repay' | 'add' | 'charge'

const LOAN_ENTRY_TITLES: Record<LoanEntryMode, string> = {
  repay: 'Repay loan',
  add: 'Take more loan',
  charge: 'Add loan charges',
}

export function LoanEntryDialog({
  loan,
  mode,
  onClose,
}: DialogProps & {
  loan: { id: string; name: string; balance: string; openingDate: string }
  mode: LoanEntryMode
}) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId } = useWorkspace()
  const accounts = useCashBankAccounts().data ?? []
  const [amount, setAmount] = React.useState('')
  const [interest, setInterest] = React.useState('')
  const [picked, setPicked] = React.useState('')
  const [date, setDate] = React.useState(localCalendarDate)
  const [note, setNote] = React.useState('')
  const accountId =
    picked ||
    (accounts.find((row) => row.type === 'bank') ?? accounts.at(0))
      ?.ledgerAccountId ||
    ''
  const repaying = mode === 'repay'
  const amountError = repaying
    ? amountProblem(amount, 'the principal', false) ||
      (Number(amount) > Number(loan.balance) &&
        `Only ${formatInr(loan.balance)} is still to repay`) ||
      (Number(amount) + Number(interest) === 0 &&
        'Enter the principal or interest paid')
    : amountProblem(amount, 'the amount')
  const interestError =
    repaying && amountProblem(interest, 'the interest', false)
  const problems = useFormProblems({
    'loan-entry-amount': amountError,
    'loan-entry-interest': interestError,
    'loan-entry-account': !accountId && 'Choose an account',
    'loan-entry-date':
      date < loan.openingDate && 'Date is before the loan started',
  })
  const repay = useMutation(trpc.cashBank.repayLoan.mutationOptions())
  const add = useMutation(trpc.cashBank.addToLoan.mutationOptions())
  const charge = useMutation(trpc.cashBank.chargeLoan.mutationOptions())

  async function submit() {
    if (!companyId || !problems.validate()) return
    const base = {
      companyId,
      loanId: loan.id,
      accountId,
      entryDate: date,
      narration: note,
    }
    try {
      if (mode === 'repay') {
        await repay.mutateAsync({
          ...base,
          principal: amount.trim(),
          interest: interest.trim(),
        })
      } else {
        const run = mode === 'add' ? add : charge
        await run.mutateAsync({ ...base, amount: amount.trim() })
      }
      await refresh()
      toast.success(
        { repay: 'Repayment', add: 'Loan amount', charge: 'Charges' }[mode] +
          ' saved',
      )
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save the loan entry')
    }
  }

  return (
    <FormDialog
      dirty={Boolean(amount || interest || note)}
      onOpenChange={onClose}
      onSubmit={submit}
      open
      pending={repay.isPending || add.isPending || charge.isPending}
      submitLabel="Save"
      title={LOAN_ENTRY_TITLES[mode]}
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          autoFocus
          error={problems.error('loan-entry-amount')}
          hint={
            mode === 'charge' ? undefined : `Owed ${formatInr(loan.balance)}`
          }
          id="loan-entry-amount"
          label={repaying ? 'Principal' : 'Amount'}
          onValueChange={setAmount}
          value={amount}
        />
        {repaying ? (
          <MoneyField
            error={problems.error('loan-entry-interest')}
            hint={
              amountError || interestError
                ? undefined
                : `Total paid ${formatInr(
                    new Decimal(amount.trim() || 0)
                      .plus(interest.trim() || 0)
                      .toFixed(2),
                  )}`
            }
            id="loan-entry-interest"
            label="Interest"
            onValueChange={setInterest}
            value={interest}
          />
        ) : null}
        <AccountField
          accounts={accounts}
          error={problems.error('loan-entry-account')}
          id="loan-entry-account"
          label={mode === 'add' ? 'Received in' : 'Paid from'}
          onValueChange={setPicked}
          value={accountId}
        />
        <Field
          error={problems.error('loan-entry-date')}
          id="loan-entry-date"
          label="Date"
        >
          <DatePicker
            id="loan-entry-date"
            min={loan.openingDate}
            onChange={setDate}
            required
            value={date}
          />
        </Field>
      </div>
      <TextField
        id="loan-entry-note"
        label="Note"
        maxLength={500}
        onValueChange={setNote}
        value={note}
      />
    </FormDialog>
  )
}
