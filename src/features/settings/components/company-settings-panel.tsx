import { useMutation, useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardContent,
  CardFooter,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { Label } from '#/components/ui/label.tsx'
import { Switch } from '#/components/ui/switch.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import {
  TextField,
  useFormProblems,
} from '#/features/banking/components/cash-bank-form.tsx'
import {
  numberedDocuments,
  prefixProblem,
} from '#/features/settings/company-settings.ts'
import { useCompanySettings } from '#/features/settings/use-company-settings.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

import type {
  CompanySettings,
  CompanySettingsPatch,
  NumberedDocument,
} from '#/features/settings/company-settings.ts'

type SwitchKey = {
  [TKey in keyof CompanySettings]: CompanySettings[TKey] extends boolean
    ? TKey
    : never
}[keyof CompanySettings]

const groups: Array<{
  title: string
  switches: Array<{ key: SwitchKey; label: string }>
}> = [
  {
    title: 'Bills',
    switches: [
      { key: 'useDueDates', label: 'Due dates on bills' },
      { key: 'roundOffTotals', label: 'Round off bills to the nearest rupee' },
      { key: 'showLastPrices', label: 'Show last prices of an item' },
      { key: 'showProfit', label: 'Show profit on the sales form' },
      { key: 'useTdsTcs', label: 'TDS and TCS on bills' },
    ],
  },
  {
    title: 'Stock',
    switches: [
      {
        key: 'blockNegativeStock',
        label: 'Stop sales of more than is in stock',
      },
    ],
  },
]

const prefixLabels: Record<NumberedDocument, string> = {
  sales: 'Sales bill',
  credit_note: 'Credit note',
  debit_note: 'Debit note',
  receipt: 'Payment received',
  payment: 'Payment made',
}

function useSaveSettings() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId } = useWorkspace()
  const mutation = useMutation(trpc.settings.update.mutationOptions())
  return {
    pending: mutation.isPending,
    async save(patch: CompanySettingsPatch) {
      if (!companyId) return false
      try {
        const saved = await mutation.mutateAsync({ companyId, patch })
        queryClient.setQueryData(
          trpc.settings.get.queryKey({ companyId }),
          saved,
        )
        toast.success('Settings saved')
        return true
      } catch (error) {
        toastActionError(error, 'Unable to save settings')
        return false
      }
    },
  }
}

export function CompanySettingsPanel() {
  const { companyId, capabilities } = useWorkspace()
  const settings = useCompanySettings()
  const canEdit = capabilities.includes('manage_company')

  return (
    <div className="grid items-start gap-4 md:grid-cols-2">
      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <Card key={group.title}>
            <CardHeader>
              <CardTitle className="text-base">{group.title}</CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col divide-y">
              {group.switches.map(({ key, label }) => (
                <SettingSwitch
                  canEdit={canEdit && settings.isReady}
                  checked={settings[key]}
                  key={key}
                  label={label}
                  name={key}
                />
              ))}
            </CardContent>
          </Card>
        ))}
      </div>
      {settings.isReady ? (
        <NumbersCard canEdit={canEdit} key={companyId} settings={settings} />
      ) : null}
    </div>
  )
}

function SettingSwitch({
  name,
  label,
  checked,
  canEdit,
}: {
  name: SwitchKey
  label: string
  checked: boolean
  canEdit: boolean
}) {
  const { pending, save } = useSaveSettings()
  const id = `setting-${name}`
  return (
    <div className="flex min-h-11 items-center justify-between gap-4">
      <Label className="flex-1 py-2" htmlFor={id}>
        {label}
      </Label>
      <Switch
        checked={pending ? !checked : checked}
        disabled={!canEdit || pending}
        id={id}
        onCheckedChange={(next) => void save({ [name]: next })}
      />
    </div>
  )
}

function NumbersCard({
  settings,
  canEdit,
}: {
  settings: CompanySettings
  canEdit: boolean
}) {
  const { pending, save } = useSaveSettings()
  const [prefixes, setPrefixes] = React.useState(settings.prefixes)
  const [days, setDays] = React.useState(
    String(settings.defaultPaymentTermsDays),
  )

  const clean = (name: NumberedDocument) => prefixes[name].trim().toUpperCase()
  const problems = Object.fromEntries([
    ...numberedDocuments.map((name, index) => {
      const twin = numberedDocuments
        .slice(0, index)
        .find((other) => clean(other) === clean(name))
      return [
        `prefix-${name}`,
        prefixProblem(prefixes[name]) ??
          (twin
            ? `Already used for ${prefixLabels[twin].toLowerCase()}`
            : null),
      ]
    }),
    [
      'default-credit-days',
      /^\d{1,3}$/.test(days.trim()) && Number(days) <= 365
        ? null
        : 'Enter whole days, 0 to 365',
    ],
  ])
  const form = useFormProblems(problems)
  const dirty =
    Number(days) !== settings.defaultPaymentTermsDays ||
    numberedDocuments.some((name) => clean(name) !== settings.prefixes[name])

  async function submit(event: React.FormEvent) {
    event.preventDefault()
    if (pending || !form.validate()) return
    const next = Object.fromEntries(
      numberedDocuments.map((name) => [name, clean(name)]),
    ) as Record<NumberedDocument, string>
    if (await save({ prefixes: next, defaultPaymentTermsDays: Number(days) })) {
      setPrefixes(next)
      form.reset()
    }
  }

  return (
    <form onSubmit={(event) => void submit(event)}>
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Numbers and credit</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4 sm:grid-cols-2">
          {numberedDocuments.map((name) => {
            const id = `prefix-${name}`
            const error = form.error(id)
            return (
              <TextField
                disabled={!canEdit}
                error={error}
                hint={error ? undefined : `${clean(name) || '…'}-0001`}
                id={id}
                inputClassName="font-mono uppercase"
                key={name}
                label={`${prefixLabels[name]} prefix`}
                onValueChange={(value) =>
                  setPrefixes((current) => ({ ...current, [name]: value }))
                }
                value={prefixes[name]}
              />
            )
          })}
          <TextField
            disabled={!canEdit}
            error={form.error('default-credit-days')}
            id="default-credit-days"
            inputClassName="font-mono tabular-nums"
            inputMode="numeric"
            label="Credit days for new parties"
            onValueChange={setDays}
            value={days}
          />
        </CardContent>
        <CardFooter className="justify-end">
          <Button disabled={!canEdit || !dirty || pending} type="submit">
            {pending ? 'Saving…' : 'Save'}
          </Button>
        </CardFooter>
      </Card>
    </form>
  )
}
