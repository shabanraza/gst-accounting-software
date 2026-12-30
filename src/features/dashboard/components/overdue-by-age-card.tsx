import { Link } from '@tanstack/react-router'
import Decimal from 'decimal.js'

import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardAction,
  CardContent,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import {
  AGEING_BUCKET_DISPLAY_LABEL,
  AGEING_BUCKET_ORDER,
} from '#/features/accounting/ageing-service.ts'
import type { AgeingBucketLabel } from '#/features/accounting/ageing-service.ts'
import { formatInr } from '#/lib/format-inr.ts'

/** What customers owe, by how late it is. */
export function OverdueByAgeCard({
  buckets,
}: {
  buckets: Record<AgeingBucketLabel, string> | undefined
}) {
  const largest = buckets
    ? Decimal.max(...AGEING_BUCKET_ORDER.map((label) => buckets[label]), 1)
    : new Decimal(1)
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Money to collect, by age</CardTitle>
        <CardAction>
          <Button asChild size="sm" variant="outline">
            <Link search={{ tab: 'ageing' }} to="/app/reports">
              See bills
            </Link>
          </Button>
        </CardAction>
      </CardHeader>
      <CardContent>
        {buckets ? (
          <dl className="flex flex-col gap-3">
            {AGEING_BUCKET_ORDER.map((label) => {
              const amount = new Decimal(buckets[label])
              const late = label !== 'not-due'
              return (
                <div
                  className="grid grid-cols-[6.5rem_minmax(0,1fr)_auto] items-center gap-3 text-sm"
                  key={label}
                >
                  <dt className="text-muted-foreground">
                    {late
                      ? `${AGEING_BUCKET_DISPLAY_LABEL[label]} late`
                      : 'Not due yet'}
                  </dt>
                  <dd aria-hidden className="h-2 rounded-full bg-muted">
                    <span
                      className={`block h-full rounded-full ${late ? 'bg-destructive' : 'bg-money-in'}`}
                      style={{
                        width: `${amount.div(largest).mul(100).toFixed(1)}%`,
                      }}
                    />
                  </dd>
                  <dd className="min-w-24 text-right font-medium tabular-nums">
                    {formatInr(amount.toFixed(2))}
                  </dd>
                </div>
              )
            })}
          </dl>
        ) : (
          <Skeleton className="h-36 w-full" />
        )}
      </CardContent>
    </Card>
  )
}
