import * as React from 'react'
import { PlusIcon } from 'lucide-react'

import { Input } from '#/components/ui/input.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectSeparator,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { Field } from '#/features/banking/components/cash-bank-form.tsx'
import { findItemGroup } from '#/features/inventory/item-groups.ts'

const ADD = '__add__'
const NONE = '__none__'

/** Picks a group, or adds one by typing its name in place. */
export function GroupField({
  id,
  label,
  value,
  onValueChange,
  groups,
  allowNone = false,
}: {
  id: string
  label: string
  value: string
  onValueChange: (value: string) => void
  groups: Array<string>
  allowNone?: boolean
}) {
  // The name being typed; null while picking from the list.
  const [typed, setTyped] = React.useState<string | null>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const options =
    value && !groups.includes(value) ? [...groups, value] : groups

  function commit() {
    const group = findItemGroup(options, typed ?? '')
    setTyped(null)
    if (group) onValueChange(group)
  }

  return (
    <Field id={id} label={label}>
      {typed === null ? (
        <Select
          onValueChange={(next) => {
            if (next === ADD) setTyped('')
            else if (next) onValueChange(next === NONE ? '' : next)
          }}
          value={value || (allowNone ? NONE : '')}
        >
          <SelectTrigger aria-label={label} className="w-full" id={id}>
            <SelectValue placeholder="Choose group" />
          </SelectTrigger>
          <SelectContent
            onCloseAutoFocus={(event) => {
              if (!inputRef.current) return
              event.preventDefault()
              inputRef.current.focus()
            }}
          >
            <SelectGroup>
              {allowNone ? <SelectItem value={NONE}>None</SelectItem> : null}
              {options.map((group) => (
                <SelectItem key={group} value={group}>
                  {group}
                </SelectItem>
              ))}
            </SelectGroup>
            <SelectSeparator />
            <SelectGroup>
              <SelectItem value={ADD}>
                <PlusIcon className="text-muted-foreground" />
                Add new group…
              </SelectItem>
            </SelectGroup>
          </SelectContent>
        </Select>
      ) : (
        <Input
          aria-label={`New ${label.toLowerCase()}`}
          autoFocus
          data-inline-add
          id={id}
          maxLength={60}
          onBlur={commit}
          onChange={(event) => setTyped(event.target.value)}
          onKeyDown={(event) => {
            if (event.key === 'Enter') {
              event.preventDefault()
              commit()
            } else if (event.key === 'Escape') {
              setTyped(null)
            }
          }}
          placeholder="Group name"
          ref={inputRef}
          value={typed}
        />
      )}
    </Field>
  )
}
