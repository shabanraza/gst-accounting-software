import * as React from 'react'
import Decimal from 'decimal.js'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'

import { DatePicker } from '#/components/ui/date-picker.tsx'
import { getFormErrorMessage } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  Field,
  FormDialog,
  OptionSelect,
  TextField,
  useFormProblems,
} from '#/features/banking/components/cash-bank-form.tsx'
import { ChoiceToggle } from '#/features/masters/components/choice-toggle.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'

import type { ItemRecord } from '#/features/inventory/item-service.ts'

type Mode = 'add' | 'reduce' | 'count'

const modeOptions = [
  { value: 'add', label: 'Add' },
  { value: 'reduce', label: 'Reduce' },
  { value: 'count', label: 'Set to counted' },
] as const

const reduceReasons = [
  { value: 'damage', label: 'Damaged' },
  { value: 'shrinkage', label: 'Lost or missing' },
  { value: 'other', label: 'Other' },
]

/** Corrects the stock of one item, kept on record as a stock journal. */
export function AdjustStockDialog({
  item,
  onClose,
}: {
  item: ItemRecord
  onClose: () => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, godowns, isReady } = useWorkspace()
  const [mode, setMode] = React.useState<Mode>('add')
  const [quantity, setQuantity] = React.useState('')
  const [reason, setReason] = React.useState('damage')
  const [date, setDate] = React.useState(localCalendarDate())
  const [godownName, setGodownName] = React.useState(
    (godowns.find((entry) => entry.isDefault) ?? godowns.at(0))?.name ?? '',
  )
  const [note, setNote] = React.useState('')
  const [formError, setFormError] = React.useState<string | null>(null)

  const stockQuery = useQuery({
    ...trpc.inventory.godownStock.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
    // Someone may have billed this item since the page was opened.
    staleTime: 0,
  })
  const inStock = new Decimal(
    stockQuery.data?.find(
      (row) => row.itemId === item.id && row.godownName === godownName,
    )?.quantity ?? 0,
  )
  const typed = /^\d{1,9}(\.\d{1,3})?$/.test(quantity.trim())
    ? new Decimal(quantity.trim())
    : null
  const next =
    typed === null
      ? null
      : mode === 'add'
        ? inStock.plus(typed)
        : mode === 'reduce'
          ? inStock.minus(typed)
          : typed

  const problems = {
    'adjust-quantity':
      typed === null
        ? quantity.trim()
          ? 'Use a number, like 5 or 2.5'
          : 'Enter the quantity'
        : mode !== 'count' && typed.isZero()
          ? 'Must be more than zero'
          : mode === 'count' && typed.eq(inStock)
            ? 'This is already the stock'
            : next?.isNegative()
              ? `Only ${inStock.toString()} ${item.baseUnit} in stock`
              : null,
  }
  const { error, validate } = useFormProblems(problems)

  const post = useMutation(
    trpc.inventory.postStockAdjustment.mutationOptions({
      onSuccess: async () => {
        await queryClient.invalidateQueries({
          queryKey: trpc.inventory.pathKey(),
        })
        toast.success('Stock updated.')
        onClose()
      },
      onError: (caught) => setFormError(getFormErrorMessage(caught)),
    }),
  )

  function submit() {
    setFormError(null)
    if (!validate() || !companyId || !next || !typed) return
    post.mutate({
      companyId,
      date,
      godownName,
      // Stock is only added by recording what is really there.
      reason:
        mode === 'reduce'
          ? (reason as 'damage' | 'shrinkage' | 'other')
          : 'physical_count',
      narration: note.trim() || undefined,
      lines: [
        {
          itemId: item.id,
          quantity: (mode === 'reduce' ? typed : next).toString(),
        },
      ],
    })
  }

  return (
    <FormDialog
      dirty={quantity !== '' || note !== ''}
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      onSubmit={submit}
      open
      pending={post.isPending || stockQuery.isPending}
      submitLabel="Update stock"
      title={`Adjust stock: ${item.name}`}
    >
      <ChoiceToggle
        label="Change"
        onValueChange={setMode}
        options={modeOptions}
        value={mode}
      />
      {godowns.length > 1 ? (
        <Field id="adjust-godown" label="Godown">
          <OptionSelect
            id="adjust-godown"
            onValueChange={setGodownName}
            options={godowns.map((godown) => ({
              value: godown.name,
              label: godown.name,
            }))}
            value={godownName}
          />
        </Field>
      ) : null}
      <TextField
        autoFocus
        error={error('adjust-quantity')}
        hint={
          stockQuery.data
            ? `${inStock.toString()} ${item.baseUnit} now${
                next && !problems['adjust-quantity']
                  ? `, ${next.toString()} after`
                  : ''
              }`
            : undefined
        }
        id="adjust-quantity"
        inputClassName="font-mono tabular-nums"
        inputMode="decimal"
        label={`${mode === 'count' ? 'Counted quantity' : 'Quantity'} (${item.baseUnit})`}
        onValueChange={setQuantity}
        value={quantity}
      />
      {mode === 'reduce' ? (
        <Field id="adjust-reason" label="Reason">
          <OptionSelect
            id="adjust-reason"
            onValueChange={setReason}
            options={reduceReasons}
            value={reason}
          />
        </Field>
      ) : null}
      <Field id="adjust-date" label="Date">
        <DatePicker
          formatValue={formatMediumDate}
          id="adjust-date"
          max={localCalendarDate()}
          onChange={setDate}
          value={date}
        />
      </Field>
      <TextField
        id="adjust-note"
        label="Note"
        maxLength={500}
        onValueChange={setNote}
        placeholder="Optional"
        value={note}
      />
      {formError ? (
        <p className="text-sm text-destructive" role="alert">
          {formError}
        </p>
      ) : null}
    </FormDialog>
  )
}
