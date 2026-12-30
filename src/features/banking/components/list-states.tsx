import type * as React from 'react'
import { RotateCwIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { Card, CardContent } from '#/components/ui/card.tsx'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { LucideIcon } from 'lucide-react'

export function ListLoading({ rows = 5 }: { rows?: number }) {
  return (
    <div aria-label="Loading" className="flex flex-col gap-3 p-4" role="status">
      {Array.from({ length: rows }, (_, index) => (
        <Skeleton className="h-8 w-full" key={index} />
      ))}
    </div>
  )
}

export function ListError({
  message,
  onRetry,
}: {
  message: string
  onRetry: () => void
}) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-sm">{message}</p>
      <Button onClick={onRetry} size="sm" variant="outline">
        <RotateCwIcon data-icon="inline-start" />
        Try again
      </Button>
    </div>
  )
}

export function ListEmpty({
  icon: Icon,
  title,
  children,
}: {
  icon: LucideIcon
  title: string
  children?: React.ReactNode
}) {
  return (
    <Empty className="py-12">
      <EmptyHeader>
        <EmptyMedia className="size-10 rounded-full" variant="icon">
          <Icon />
        </EmptyMedia>
        <EmptyTitle>{title}</EmptyTitle>
      </EmptyHeader>
      {children ? <EmptyContent>{children}</EmptyContent> : null}
    </Empty>
  )
}

export function NoMatch({ onClear }: { onClear: () => void }) {
  return (
    <div className="flex flex-col items-center gap-3 px-4 py-12 text-center">
      <p className="text-sm">Nothing matches</p>
      <Button onClick={onClear} size="sm" variant="outline">
        Clear search and filters
      </Button>
    </div>
  )
}

export type SummaryFigure = {
  label: string
  value: string | undefined
  tone?: 'money-in' | 'money-out'
}

export function SummaryStrip({ figures }: { figures: Array<SummaryFigure> }) {
  return (
    <Card className="py-0">
      <CardContent className="grid grid-cols-2 gap-x-6 gap-y-3 px-4 py-4 sm:flex sm:flex-wrap sm:gap-x-12">
        {figures.map((figure) => (
          <div className="flex min-w-0 flex-col gap-0.5" key={figure.label}>
            <span className="text-xs text-muted-foreground">
              {figure.label}
            </span>
            {figure.value === undefined ? (
              <Skeleton className="h-6 w-24" />
            ) : (
              <span
                className={cn(
                  'font-mono text-base font-semibold tabular-nums sm:text-lg',
                  Number(figure.value) < 0
                    ? 'text-destructive'
                    : figure.tone === 'money-in'
                      ? 'text-money-in'
                      : figure.tone === 'money-out'
                        ? 'text-money-out'
                        : '',
                )}
              >
                {formatInr(figure.value)}
              </span>
            )}
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
