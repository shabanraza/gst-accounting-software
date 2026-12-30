import * as React from 'react'

import { Label } from '#/components/ui/label.tsx'
import { cn } from '#/lib/utils.ts'

/** The message under a field that is wrong. */
export function FieldError({
  id,
  children,
}: {
  id?: string
  children?: string
}) {
  return children ? (
    <p className="text-xs text-destructive" id={id} role="alert">
      {children}
    </p>
  ) : null
}

/** What a control needs so its label and message are read out with it. */
export type FieldControlProps = {
  id: string
  'aria-invalid': true | undefined
  'aria-describedby': string | undefined
}

/** Label, control and message. The control gets the ids that tie them up. */
export function FormField({
  label,
  error,
  required,
  className,
  children,
}: {
  label: string
  error?: string
  required?: boolean
  className?: string
  children: (control: FieldControlProps) => React.ReactNode
}) {
  const id = React.useId()
  const errorId = `${id}-error`
  return (
    <div className={cn('flex min-w-0 flex-col gap-1.5', className)}>
      <Label className="text-xs font-medium" htmlFor={id}>
        {label}
        {required ? (
          <span aria-hidden className="text-destructive">
            *
          </span>
        ) : null}
      </Label>
      {children({
        id,
        'aria-invalid': error ? true : undefined,
        'aria-describedby': error ? errorId : undefined,
      })}
      <FieldError id={errorId}>{error}</FieldError>
    </div>
  )
}

/** Puts the cursor in the first wrong field once the errors are on screen. */
export function focusFirstInvalid(form: HTMLElement | null) {
  requestAnimationFrame(() => {
    const field = form?.querySelector<HTMLElement>('[aria-invalid="true"]')
    if (!field) return
    field.scrollIntoView({ block: 'center' })
    field.focus({ preventScroll: true })
    if (field instanceof HTMLInputElement) field.select()
  })
}
