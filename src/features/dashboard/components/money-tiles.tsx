import { Link } from '@tanstack/react-router'
import {
  HandCoinsIcon,
  LandmarkIcon,
  ReceiptIndianRupeeIcon,
  TrendingUpIcon,
} from 'lucide-react'
import type { CSSProperties, ReactNode } from 'react'

import { Badge } from '#/components/ui/badge.tsx'
import { Card, CardContent } from '#/components/ui/card.tsx'
import { CountUpNumber } from '#/components/ui/count-up.tsx'
import { Skeleton } from '#/components/ui/skeleton.tsx'
import { moneyTone } from '#/features/dashboard/money-tone.ts'
import { periodChangeBadgeIntent } from '#/lib/badge-intent.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { OwnerDashboardSnapshot } from '#/features/dashboard/dashboard-owner-service.ts'
import type { MonthFigure } from '#/features/dashboard/dashboard-view.ts'

type Tile = {
  key: string
  label: string
  icon: typeof TrendingUpIcon
  /** Colour of the icon, from the semantic palette. */
  iconTone: string
  value: string
  toneClassName: string
  footer: ReactNode
  to: string
  search?: { tab: 'ageing' }
}

const footerClassName = 'truncate text-xs text-muted-foreground'

function TileCard({ tile }: { tile: Tile }) {
  const Icon = tile.icon
  return (
    <Link
      className="group/tile rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/50"
      search={tile.search}
      to={tile.to}
    >
      <Card className="h-full transition-shadow duration-(--duration-fast) group-hover/tile:shadow-(--elevation-2)">
        <CardContent className="flex min-w-0 flex-col gap-1.5">
          <span className="flex items-center justify-between gap-2">
            <span className="truncate text-xs font-medium text-muted-foreground">
              {tile.label}
            </span>
            <span
              className="icon-duotone grid size-7 shrink-0 place-items-center rounded-lg bg-[color-mix(in_oklch,var(--icon-tone)_14%,transparent)]"
              style={{ '--icon-tone': tile.iconTone } as CSSProperties}
            >
              <Icon className="size-4" />
            </span>
          </span>
          <span
            className={cn(
              'truncate text-lg font-semibold tabular-nums sm:text-xl lg:text-2xl 2xl:text-3xl',
              moneyTone(tile.value, tile.toneClassName),
            )}
          >
            <CountUpNumber format={formatInr} value={Number(tile.value)} />
          </span>
          {tile.footer}
        </CardContent>
      </Card>
    </Link>
  )
}

/**
 * The four numbers an owner checks first: what they are owed, what they owe,
 * what they sold and what came in. Each opens the screen behind it.
 */
export function MoneyTiles({
  snapshot,
  sales,
  isToday,
}: {
  isToday: boolean
  snapshot: OwnerDashboardSnapshot | undefined
  sales: MonthFigure | undefined
}) {
  if (!snapshot) {
    return (
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, index) => (
          <Card key={index}>
            <CardContent className="flex flex-col gap-2">
              <Skeleton className="h-3 w-20" />
              <Skeleton className="h-6 w-28" />
              <Skeleton className="h-3 w-24" />
            </CardContent>
          </Card>
        ))}
      </div>
    )
  }

  const { balances } = snapshot
  const overdue = Number(balances.receivableOverdue)
  const dueSoon = Number(balances.payableDueThisWeek)

  const tiles: Array<Tile> = [
    {
      key: 'receivable',
      label: "You'll get",
      icon: HandCoinsIcon,
      iconTone: 'var(--money-in)',
      value: balances.receivableTotal,
      toneClassName: 'text-money-in',
      to: '/app/reports',
      search: { tab: 'ageing' },
      footer:
        overdue > 0 ? (
          <span className="truncate text-xs font-medium text-destructive">
            {formatInr(overdue)} overdue
          </span>
        ) : (
          <span className={footerClassName}>Nothing overdue</span>
        ),
    },
    {
      key: 'payable',
      label: "You'll give",
      icon: ReceiptIndianRupeeIcon,
      iconTone: 'var(--money-out)',
      value: balances.payableTotal,
      toneClassName: 'text-money-out',
      to: '/app/reports',
      search: { tab: 'ageing' },
      footer:
        dueSoon > 0 ? (
          <span className="truncate text-xs font-medium text-warning">
            {formatInr(dueSoon)} due within 7 days
          </span>
        ) : (
          <span className={footerClassName}>Nothing due this week</span>
        ),
    },
    {
      key: 'sales',
      label: isToday ? "Today's sale" : 'Sale on this day',
      icon: TrendingUpIcon,
      iconTone: 'var(--money-in)',
      value: snapshot.today.salesTotal,
      toneClassName: 'text-foreground',
      to: '/app/sales',
      footer: (
        <span className="flex min-w-0 items-center gap-1.5">
          <span className={footerClassName}>
            This month {formatInr(snapshot.monthCompare.current.salesTotal)}
          </span>
          {sales?.change ? (
            <Badge
              className="max-sm:hidden"
              variant={periodChangeBadgeIntent(sales.change)}
            >
              {sales.change.label}
            </Badge>
          ) : null}
        </span>
      ),
    },
    {
      key: 'cash',
      label: isToday ? 'Received today' : 'Received on this day',
      icon: LandmarkIcon,
      iconTone: 'var(--banking)',
      value: snapshot.today.moneyIn,
      toneClassName: 'text-foreground',
      to: '/app/payments',
      footer: (
        <span className={footerClassName}>
          Cash and bank {formatInr(balances.cashBankBalance)}
        </span>
      ),
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map((tile) => (
        <TileCard key={tile.key} tile={tile} />
      ))}
    </div>
  )
}
