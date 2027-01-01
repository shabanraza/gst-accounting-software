import * as React from 'react'
import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import Decimal from 'decimal.js'
import {
  CheckIcon,
  ChevronDownIcon,
  ChevronsUpDownIcon,
  PlusIcon,
  XIcon,
} from 'lucide-react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import { Checkbox } from '#/components/ui/checkbox.tsx'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible.tsx'
import {
  Command,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from '#/components/ui/command.tsx'
import { DatePicker } from '#/components/ui/date-picker.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '#/components/ui/popover.tsx'
import {
  formatGstRateLabel,
  gstRateOptions,
} from '#/features/app-shell/data/india-masters.ts'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  AccountField,
  Field,
  FormDialog,
  MoneyField,
  OptionSelect,
  TextField,
  amountProblem,
  errorProps,
  useCashBankAccounts,
  useFormProblems,
  useRefreshCashBank,
} from '#/features/banking/components/cash-bank-form.tsx'
import { expenseGst } from '#/features/expenses/expense-service.ts'
import { isValidGstin } from '#/features/gst/gst-validation.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

/** Offered until the shop has a category of that name; created when picked. */
const COMMON_CATEGORIES = [
  'Rent',
  'Salary & wages',
  'Electricity',
  'Phone & internet',
  'Transport & delivery',
  'Tea & snacks',
  'Repairs & maintenance',
  'Packing material',
  'Bank charges',
]

/** Ledgers other pages post to; picking one here would mix up the reports. */
const AUTOMATIC_LEDGERS = new Set([
  'cogs',
  'purchase',
  'stock_adjustment',
  'cash_difference',
  'loan_interest',
  'loan_charges',
  'manufacturing_cost',
])

function useExpenseCategories() {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const query = useQuery(
    trpc.accounting.listLedgerAccounts.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  return (query.data ?? [])
    .filter(
      (row) =>
        row.accountType === 'expense' &&
        !(row.systemKey && AUTOMATIC_LEDGERS.has(row.systemKey)),
    )
    .map((row) => ({
      id: row.id,
      name: row.systemKey === 'expenses' ? 'General' : row.name,
    }))
}

function CategoryPicker({
  id,
  value,
  onValueChange,
  error,
}: {
  id: string
  value: string
  onValueChange: (value: string) => void
  error?: string
}) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId } = useWorkspace()
  const categories = useExpenseCategories()
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState('')
  const [created, setCreated] = React.useState<{
    id: string
    name: string
  } | null>(null)
  const add = useMutation(trpc.expenses.addCategory.mutationOptions())

  const taken = new Set(categories.map((row) => row.name.toLowerCase()))
  const typed = search.trim()
  const matches = (name: string) =>
    name.toLowerCase().includes(typed.toLowerCase())
  const shown = categories.filter((row) => matches(row.name))
  const suggestions = COMMON_CATEGORIES.filter(
    (name) => !taken.has(name.toLowerCase()) && matches(name),
  )
  const canAdd =
    typed !== '' &&
    !taken.has(typed.toLowerCase()) &&
    !suggestions.some((name) => name.toLowerCase() === typed.toLowerCase())
  const selected = [...categories, ...(created ? [created] : [])].find(
    (row) => row.id === value,
  )

  function choose(categoryId: string) {
    onValueChange(categoryId)
    setOpen(false)
    setSearch('')
  }

  async function create(name: string) {
    if (!companyId || add.isPending) return
    try {
      const category = await add.mutateAsync({ companyId, name })
      setCreated({ id: category.id, name: category.name })
      choose(category.id)
      await refresh()
    } catch (reason) {
      toastActionError(reason, 'Could not add the category')
    }
  }

  return (
    <Popover onOpenChange={setOpen} open={open}>
      <PopoverTrigger asChild>
        <Button
          aria-expanded={open}
          className="w-full justify-between font-normal"
          id={id}
          role="combobox"
          type="button"
          variant="outline"
          {...errorProps(id, error)}
        >
          <span
            className={selected ? 'truncate' : 'truncate text-muted-foreground'}
          >
            {selected?.name ?? 'Choose category'}
          </span>
          <ChevronsUpDownIcon
            className="text-muted-foreground"
            data-icon="inline-end"
          />
        </Button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="w-(--radix-popover-trigger-width) p-0"
      >
        <Command shouldFilter={false}>
          <CommandInput
            maxLength={80}
            onValueChange={setSearch}
            placeholder="Search or type a new one"
            value={search}
          />
          <CommandList>
            <CommandGroup>
              {shown.map((row) => (
                <CommandItem
                  key={row.id}
                  onSelect={() => choose(row.id)}
                  value={row.id}
                >
                  {row.name}
                  {row.id === value ? <CheckIcon className="ml-auto" /> : null}
                </CommandItem>
              ))}
              {canAdd ? (
                <CommandItem
                  disabled={add.isPending}
                  onSelect={() => void create(typed)}
                  value={`add ${typed}`}
                >
                  <PlusIcon />
                  Add &quot;{typed}&quot;
                </CommandItem>
              ) : null}
            </CommandGroup>
            {suggestions.length > 0 ? (
              <CommandGroup heading="Common categories">
                {suggestions.map((name) => (
                  <CommandItem
                    disabled={add.isPending}
                    key={name}
                    onSelect={() => void create(name)}
                    value={name}
                  >
                    <PlusIcon />
                    {name}
                  </CommandItem>
                ))}
              </CommandGroup>
            ) : null}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  )
}

type ItemRow = { key: number; name: string; quantity: string; rate: string }

const emptyRow = (key: number): ItemRow => ({
  key,
  name: '',
  quantity: '1',
  rate: '',
})

const isNumber = (value: string) => /^\d{1,9}(\.\d{1,3})?$/.test(value.trim())
const isBlank = (row: ItemRow) => !row.name.trim() && !row.rate.trim()

function rowAmount(row: ItemRow) {
  const quantity = row.quantity.trim() || '1'
  if (!isNumber(quantity) || !isNumber(row.rate)) return new Decimal(0)
  return new Decimal(quantity).times(row.rate.trim()).toDecimalPlaces(2)
}

export function ExpenseDialog({ onClose }: { onClose: () => void }) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId, company } = useWorkspace()
  const accounts = useCashBankAccounts().data ?? []
  const [form, setForm] = React.useState({
    categoryId: '',
    amount: '',
    date: localCalendarDate(),
    note: '',
    paidFrom: '',
    gstRate: '0.00',
    supplierName: '',
    supplierGstin: '',
    billNumber: '',
    claimItc: true,
  })
  const [rows, setRows] = React.useState<Array<ItemRow>>([])
  const [moreOpen, setMoreOpen] = React.useState(false)
  const nextKey = React.useRef(0)
  const set = (patch: Partial<typeof form>) =>
    setForm((current) => ({ ...current, ...patch }))
  const setRow = (key: number, patch: Partial<ItemRow>) =>
    setRows((current) =>
      current.map((row) => (row.key === key ? { ...row, ...patch } : row)),
    )

  const paidFrom = form.paidFrom || (accounts.at(0)?.ledgerAccountId ?? '')
  const filledRows = rows.filter((row) => !isBlank(row))
  const amount =
    rows.length > 0
      ? filledRows
          .reduce((sum, row) => sum.plus(rowAmount(row)), new Decimal(0))
          .toFixed(2)
      : form.amount.trim()
  const amountError = amountProblem(amount, 'the amount')
  const hasGst = Number(form.gstRate) > 0
  const claiming = hasGst && form.claimItc
  const gstin = form.supplierGstin.trim().toUpperCase()
  const problems = useFormProblems({
    'exp-category': !form.categoryId && 'Choose what this was for',
    'exp-amount': rows.length === 0 && amountError,
    ...Object.fromEntries(
      filledRows.flatMap((row) => [
        [`exp-name-${row.key}`, !row.name.trim() && 'Enter a name'],
        [
          `exp-qty-${row.key}`,
          !(isNumber(row.quantity) && Number(row.quantity) > 0) &&
            'Check the quantity',
        ],
        [
          `exp-rate-${row.key}`,
          !(isNumber(row.rate) && Number(row.rate) > 0) && 'Enter the price',
        ],
      ]),
    ),
    'exp-add-row':
      rows.length > 0 && filledRows.length === 0 && 'Fill at least one row',
    'exp-account': !paidFrom && 'Choose an account',
    'exp-gstin':
      hasGst &&
      (gstin
        ? !isValidGstin(gstin) && 'This GSTIN is not valid'
        : claiming && 'Needed to claim tax credit'),
    'exp-bill':
      claiming && !form.billNumber.trim() && 'Needed to claim tax credit',
  })
  const gst =
    hasGst && !amountError
      ? expenseGst({
          amount,
          gstRate: form.gstRate,
          supplierGstin: gstin,
          companyStateCode: company?.stateCode,
        })
      : new Decimal(0)
  const save = useMutation(trpc.expenses.post.mutationOptions())
  const rowErrors = filledRows
    .flatMap((row) => [
      problems.error(`exp-name-${row.key}`),
      problems.error(`exp-qty-${row.key}`),
      problems.error(`exp-rate-${row.key}`),
    ])
    .filter(Boolean)

  async function submit() {
    if (!companyId || !problems.validate()) return
    try {
      const expense = await save.mutateAsync({
        companyId,
        expenseDate: form.date,
        narration: form.note,
        amount,
        expenseAccountId: form.categoryId,
        paymentAccountId: paidFrom,
        gstRate: form.gstRate,
        supplierName: hasGst ? form.supplierName : '',
        supplierGstin: hasGst ? gstin : '',
        billNumber: hasGst ? form.billNumber : '',
        claimItc: claiming,
        companyStateCode: company?.stateCode,
        items: filledRows.map(({ name, quantity, rate }) => ({
          name,
          quantity,
          rate,
        })),
      })
      await refresh()
      toast.success(`Expense of ${formatInr(expense.amount)} saved`)
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save the expense')
    }
  }

  return (
    <FormDialog
      dirty={Boolean(
        form.categoryId || form.amount || form.note || filledRows.length,
      )}
      onOpenChange={onClose}
      onSubmit={submit}
      open
      pending={save.isPending}
      submitLabel="Save expense"
      title="New expense"
      wide
    >
      <div className="grid gap-4 sm:grid-cols-2">
        <Field
          error={problems.error('exp-category')}
          id="exp-category"
          label="Category"
        >
          <CategoryPicker
            error={problems.error('exp-category')}
            id="exp-category"
            onValueChange={(categoryId) => set({ categoryId })}
            value={form.categoryId}
          />
        </Field>
        <Field id="exp-date" label="Date">
          <DatePicker
            id="exp-date"
            onChange={(date) => set({ date })}
            required
            value={form.date}
          />
        </Field>
        {rows.length > 0 ? null : (
          <MoneyField
            error={problems.error('exp-amount')}
            id="exp-amount"
            label={hasGst ? 'Amount before GST' : 'Amount'}
            onValueChange={(value) => set({ amount: value })}
            value={form.amount}
          />
        )}
        <AccountField
          accounts={accounts}
          error={problems.error('exp-account')}
          id="exp-account"
          label="Paid from"
          onValueChange={(value) => set({ paidFrom: value })}
          value={paidFrom}
        />
      </div>

      {rows.length > 0 ? (
        <div className="flex flex-col gap-2" data-ui="data">
          <div className="grid grid-cols-[minmax(0,1fr)_3.5rem_5.5rem_1.75rem] items-center gap-x-2 gap-y-2 sm:grid-cols-[minmax(0,1fr)_4rem_6rem_6rem_1.75rem]">
            <span className="text-xs text-muted-foreground">Item</span>
            <span className="text-right text-xs text-muted-foreground">
              Qty
            </span>
            <span className="text-right text-xs text-muted-foreground">
              Price
            </span>
            <span className="hidden text-right text-xs text-muted-foreground sm:block">
              Amount
            </span>
            <span />
            {rows.map((row, index) => (
              <React.Fragment key={row.key}>
                <Input
                  aria-invalid={
                    problems.error(`exp-name-${row.key}`) ? true : undefined
                  }
                  aria-label={`Item ${index + 1}`}
                  autoFocus={index === rows.length - 1}
                  id={`exp-name-${row.key}`}
                  maxLength={120}
                  onChange={(event) =>
                    setRow(row.key, { name: event.target.value })
                  }
                  value={row.name}
                />
                <Input
                  aria-invalid={
                    problems.error(`exp-qty-${row.key}`) ? true : undefined
                  }
                  aria-label={`Quantity ${index + 1}`}
                  className="text-right font-mono tabular-nums"
                  id={`exp-qty-${row.key}`}
                  inputMode="decimal"
                  onChange={(event) =>
                    setRow(row.key, { quantity: event.target.value })
                  }
                  value={row.quantity}
                />
                <Input
                  aria-invalid={
                    problems.error(`exp-rate-${row.key}`) ? true : undefined
                  }
                  aria-label={`Price ${index + 1}`}
                  className="text-right font-mono tabular-nums"
                  id={`exp-rate-${row.key}`}
                  inputMode="decimal"
                  onChange={(event) =>
                    setRow(row.key, { rate: event.target.value })
                  }
                  value={row.rate}
                />
                <span className="hidden text-right font-mono text-sm tabular-nums sm:block">
                  {formatInr(rowAmount(row).toFixed(2))}
                </span>
                <Button
                  aria-label={`Remove item ${index + 1}`}
                  onClick={() =>
                    setRows((current) =>
                      current.filter((entry) => entry.key !== row.key),
                    )
                  }
                  size="icon-sm"
                  type="button"
                  variant="ghost"
                >
                  <XIcon />
                </Button>
              </React.Fragment>
            ))}
          </div>
          {rowErrors.length > 0 || problems.error('exp-add-row') ? (
            <p className="text-sm text-destructive" role="alert">
              {rowErrors[0] ?? problems.error('exp-add-row')}
            </p>
          ) : null}
        </div>
      ) : null}
      <Button
        className="-ml-2 self-start"
        id="exp-add-row"
        onClick={() => {
          const key = nextKey.current
          nextKey.current += 1
          setRows((current) => [
            ...current,
            current.length === 0 && form.amount
              ? { ...emptyRow(key), rate: form.amount }
              : emptyRow(key),
          ])
        }}
        size="sm"
        type="button"
        variant="ghost"
      >
        <PlusIcon data-icon="inline-start" />
        {rows.length > 0 ? 'Add row' : 'List items'}
      </Button>

      <TextField
        id="exp-note"
        label="Note"
        maxLength={500}
        onValueChange={(note) => set({ note })}
        value={form.note}
      />

      <Collapsible onOpenChange={setMoreOpen} open={moreOpen || hasGst}>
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
            GST on this expense
          </Button>
        </CollapsibleTrigger>
        <CollapsibleContent className="flex flex-col gap-4 pt-3">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field id="exp-gst" label="GST rate">
              <OptionSelect
                id="exp-gst"
                onValueChange={(gstRate) => set({ gstRate })}
                options={gstRateOptions.map((rate) => ({
                  value: rate,
                  label: formatGstRateLabel(rate),
                }))}
                value={form.gstRate}
              />
            </Field>
            {hasGst ? (
              <>
                <TextField
                  id="exp-supplier"
                  label="Supplier"
                  onValueChange={(supplierName) => set({ supplierName })}
                  value={form.supplierName}
                />
                <TextField
                  error={problems.error('exp-gstin')}
                  id="exp-gstin"
                  inputClassName="font-mono uppercase"
                  label="Supplier GSTIN"
                  maxLength={15}
                  onValueChange={(value) =>
                    set({ supplierGstin: value.toUpperCase() })
                  }
                  value={form.supplierGstin}
                />
                <TextField
                  error={problems.error('exp-bill')}
                  id="exp-bill"
                  label="Bill number"
                  onValueChange={(billNumber) => set({ billNumber })}
                  value={form.billNumber}
                />
              </>
            ) : null}
          </div>
          {hasGst ? (
            <div className="flex items-center gap-2">
              <Checkbox
                checked={form.claimItc}
                id="exp-itc"
                onCheckedChange={(checked) =>
                  set({ claimItc: checked === true })
                }
              />
              <Label className="font-normal" htmlFor="exp-itc">
                Claim input tax credit
              </Label>
            </div>
          ) : null}
        </CollapsibleContent>
      </Collapsible>

      {(hasGst || rows.length > 0) && !amountError ? (
        <dl className="grid grid-cols-2 gap-1 border-t pt-3 text-sm">
          {hasGst ? (
            <>
              <dt className="text-muted-foreground">GST</dt>
              <dd className="text-right font-mono tabular-nums">
                {formatInr(gst.toFixed(2))}
              </dd>
            </>
          ) : null}
          <dt className="font-medium">Total paid</dt>
          <dd className="text-right font-mono font-medium tabular-nums">
            {formatInr(gst.plus(amount).toFixed(2))}
          </dd>
        </dl>
      ) : null}
    </FormDialog>
  )
}
