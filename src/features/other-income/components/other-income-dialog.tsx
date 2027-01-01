import * as React from 'react'
import { skipToken, useMutation, useQuery } from '@tanstack/react-query'
import { toast } from 'sonner'

import { DatePicker } from '#/components/ui/date-picker.tsx'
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
  useCashBankAccounts,
  useFormProblems,
  useRefreshCashBank,
} from '#/features/banking/components/cash-bank-form.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { localCalendarDate } from '#/lib/calendar-date.ts'

/** Offered until the shop has a category of that name; created on save. */
const COMMON_CATEGORIES = [
  'Rent received',
  'Commission received',
  'Interest received',
  'Discount received',
  'Scrap sales',
]
const NEW = 'new'
const SUGGESTED = 'suggested:'

export function OtherIncomeDialog({ onClose }: { onClose: () => void }) {
  const trpc = useTRPC()
  const refresh = useRefreshCashBank()
  const { companyId, isReady } = useWorkspace()
  const accounts = useCashBankAccounts().data ?? []
  const ledgers =
    useQuery(
      trpc.accounting.listLedgerAccounts.queryOptions(
        companyId && isReady ? { companyId } : skipToken,
      ),
    ).data ?? []
  const addCategory = useMutation(
    trpc.cashBank.addIncomeCategory.mutationOptions(),
  )
  const addIncome = useMutation(trpc.cashBank.addIncome.mutationOptions())

  const [today] = React.useState(localCalendarDate)
  const [category, setCategory] = React.useState('')
  const [name, setName] = React.useState('')
  const [account, setAccount] = React.useState('')
  const [amount, setAmount] = React.useState('')
  const [date, setDate] = React.useState(today)
  const [note, setNote] = React.useState('')

  const own = ledgers.filter(
    (row) => row.accountType === 'income' && !row.systemKey,
  )
  const taken = new Set(own.map((row) => row.name.toLowerCase()))
  const options = [
    ...own.map((row) => ({ value: row.id, label: row.name })),
    ...COMMON_CATEGORIES.filter((row) => !taken.has(row.toLowerCase())).map(
      (row) => ({ value: `${SUGGESTED}${row}`, label: row }),
    ),
    { value: NEW, label: 'New category…' },
  ]
  const into = account || accounts.at(0)?.ledgerAccountId || ''
  const form = useFormProblems({
    'income-category': !category && 'Choose what the money was for',
    'income-category-name':
      category === NEW && !name.trim() && 'Enter the category name',
    'income-amount': amountProblem(amount, 'the amount'),
    'income-account': !into && 'Choose where the money went',
  })

  async function save() {
    if (!companyId || !form.validate()) return
    try {
      let categoryId = category
      const wanted =
        category === NEW
          ? name.trim()
          : category.startsWith(SUGGESTED)
            ? category.slice(SUGGESTED.length)
            : ''
      if (wanted) {
        const created = await addCategory.mutateAsync({
          companyId,
          name: wanted,
        })
        categoryId = created.id
        // A retry after a failed save must not create it twice.
        setCategory(created.id)
        await refresh()
      }
      await addIncome.mutateAsync({
        companyId,
        categoryId,
        accountId: into,
        amount: amount.trim(),
        entryDate: date,
        narration: note.trim(),
      })
      await refresh()
      toast.success('Income saved')
      onClose()
    } catch (error) {
      toastActionError(error, 'Could not save the income')
    }
  }

  return (
    <FormDialog
      dirty={Boolean(category || amount || note || date !== today)}
      onOpenChange={(open) => !open && onClose()}
      onSubmit={() => void save()}
      open
      pending={addCategory.isPending || addIncome.isPending}
      submitLabel="Save"
      title="New income"
    >
      <Field
        error={form.error('income-category')}
        id="income-category"
        label="Category"
      >
        <OptionSelect
          error={form.error('income-category')}
          id="income-category"
          onValueChange={setCategory}
          options={options}
          placeholder="Choose category"
          value={category}
        />
      </Field>
      {category === NEW ? (
        <TextField
          error={form.error('income-category-name')}
          id="income-category-name"
          label="Category name"
          maxLength={80}
          onValueChange={setName}
          value={name}
        />
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <MoneyField
          error={form.error('income-amount')}
          id="income-amount"
          label="Amount"
          onValueChange={setAmount}
          value={amount}
        />
        <Field id="income-date" label="Date">
          <DatePicker id="income-date" onChange={setDate} value={date} />
        </Field>
      </div>
      <AccountField
        accounts={accounts}
        error={form.error('income-account')}
        id="income-account"
        label="Received in"
        onValueChange={setAccount}
        value={into}
      />
      <TextField
        id="income-note"
        label="Note"
        maxLength={500}
        onValueChange={setNote}
        value={note}
      />
    </FormDialog>
  )
}
