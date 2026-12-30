import type { ReactNode } from 'react'

import { Skeleton } from '#/components/ui/skeleton.tsx'
import { cn } from '#/lib/utils.ts'

export type SummaryFigure = {
  label: string
  value: ReactNode
  /** `alert` is for overdue amounts only. */
  tone?: 'default' | 'money-in' | 'money-out' | 'alert'
  /** Makes the figure a shortcut that narrows the list. */
  onSelect?: () => void
  selected?: boolean
}

const toneClass = {
  default: 'text-foreground',
  'money-in': 'text-money-in',
  'money-out': 'text-money-out',
  alert: 'text-destructive',
}

/** The quiet row of totals above a list. Totals cover the whole filter. */
export function SummaryStrip({
  figures,
  loading = false,
}: {
  figures: Array<SummaryFigure>
  loading?: boolean
}) {
  return (
    <dl
      className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border bg-border sm:grid-cols-[repeat(auto-fit,minmax(8.5rem,1fr))]"
      data-slot="summary-strip"
    >
      {figures.map((figure) => {
        const body = (
          <>
            <dt className="text-xs text-muted-foreground">{figure.label}</dt>
            <dd
              className={cn(
                'text-base font-semibold tabular-nums sm:text-lg',
                toneClass[figure.tone ?? 'default'],
              )}
            >
              {loading ? <Skeleton className="h-6 w-20" /> : figure.value}
            </dd>
          </>
        )
        const className =
          'flex min-w-0 flex-col gap-0.5 bg-card px-4 py-3 text-left max-sm:last:odd:col-span-2'
        return figure.onSelect ? (
          <button
            aria-pressed={figure.selected}
            className={cn(
              className,
              'transition-colors duration-(--duration-fast) outline-none hover:bg-muted/50 focus-visible:bg-muted aria-pressed:bg-muted',
            )}
            key={figure.label}
            onClick={figure.onSelect}
            type="button"
          >
            {body}
          </button>
        ) : (
          <div className={className} key={figure.label}>
            {body}
          </div>
        )
      })}
    </dl>
  )
}
