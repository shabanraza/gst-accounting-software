import * as React from 'react'
import { skipToken, useQuery } from '@tanstack/react-query'

import { FormField } from '#/components/form-field.tsx'
import { Input } from '#/components/ui/input.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'

/** Pick a name used before, or type a new one. */
export function SalespersonField({
  value,
  onChange,
}: {
  value: string
  onChange: (value: string) => void
}) {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const listId = React.useId()
  const names = useQuery(
    trpc.sales.listSalespersons.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  ).data

  return (
    <FormField label="Salesperson">
      {(control) => (
        <>
          <Input
            {...control}
            autoComplete="off"
            list={listId}
            maxLength={80}
            onBlur={() => {
              // "asha" typed for "Asha" stays one person in reports.
              const known = names?.find(
                (name) => name.toLowerCase() === value.trim().toLowerCase(),
              )
              if (known && known !== value) onChange(known)
            }}
            onChange={(event) => onChange(event.target.value)}
            value={value}
          />
          <datalist id={listId}>
            {names?.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </>
      )}
    </FormField>
  )
}
