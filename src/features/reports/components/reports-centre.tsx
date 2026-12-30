import * as React from 'react'
import { Link } from '@tanstack/react-router'
import {
  BookOpenIcon,
  ClockIcon,
  LandmarkIcon,
  LayoutListIcon,
  PackageIcon,
  ReceiptIndianRupeeIcon,
  SearchXIcon,
  ShoppingCartIcon,
  StarIcon,
  StoreIcon,
  UsersIcon,
  WalletIcon,
} from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty.tsx'
import { SearchInput } from '#/components/ui/search-input.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { FavouriteButton } from '#/features/reports/components/favourite-button.tsx'
import {
  REPORT_CATALOG,
  REPORT_CATEGORIES,
  catalogReport,
  searchReports,
} from '#/features/reports/report-catalog.ts'
import {
  readFavourites,
  readRecent,
  toggleFavourite,
} from '#/features/reports/report-preferences.ts'
import { cn } from '#/lib/utils.ts'

import type { LucideIcon } from 'lucide-react'
import type {
  CatalogReport,
  CatalogReportId,
  ReportCategory,
} from '#/features/reports/report-catalog.ts'

const ICONS: Record<ReportCategory, LucideIcon> = {
  sales: StoreIcon,
  purchase: ShoppingCartIcon,
  parties: UsersIcon,
  stock: PackageIcon,
  gst: ReceiptIndianRupeeIcon,
  accounts: BookOpenIcon,
  expenses: WalletIcon,
  money: LandmarkIcon,
}

const VIEWS: Array<{ id: string; label: string; icon: LucideIcon }> = [
  { id: 'all', label: 'All reports', icon: LayoutListIcon },
  { id: 'favourites', label: 'Favourites', icon: StarIcon },
  { id: 'recent', label: 'Recent', icon: ClockIcon },
  ...REPORT_CATEGORIES.map((row) => ({ ...row, icon: ICONS[row.id] })),
]

const reportsOf = (ids: Array<CatalogReportId>) =>
  ids.flatMap((id) => catalogReport(id) ?? [])

/** Every report by category, with a search, favourites and recent ones. */
export function ReportsCentre({
  view = 'all',
  onViewChange,
}: {
  view?: string
  onViewChange: (view: string | undefined) => void
}) {
  const { companyId } = useWorkspace()
  const [text, setText] = React.useState('')
  const [favourites, setFavourites] = React.useState<Array<CatalogReportId>>([])
  const [recent, setRecent] = React.useState<Array<CatalogReportId>>([])
  React.useEffect(() => {
    if (!companyId) return
    setFavourites(readFavourites(companyId))
    setRecent(readRecent(companyId))
  }, [companyId])

  const current = VIEWS.some((row) => row.id === view) ? view : 'all'
  const searching = text.trim() !== ''
  const byCategory = (reports: ReadonlyArray<CatalogReport>) =>
    REPORT_CATEGORIES.map((category) => ({
      title: category.label,
      reports: reports.filter((report) => report.category === category.id),
    })).filter((group) => group.reports.length > 0)

  const groups = searching
    ? byCategory(searchReports(REPORT_CATALOG, text))
    : current === 'favourites'
      ? [{ title: 'Favourites', reports: reportsOf(favourites) }]
      : current === 'recent'
        ? [{ title: 'Recent', reports: reportsOf(recent) }]
        : current === 'all'
          ? [
              ...(favourites.length > 0
                ? [{ title: 'Favourites', reports: reportsOf(favourites) }]
                : []),
              ...byCategory(REPORT_CATALOG),
            ]
          : byCategory(
              REPORT_CATALOG.filter((report) => report.category === current),
            )
  const isEmpty = groups.every((group) => group.reports.length === 0)

  return (
    <WorkspacePage
      actions={
        <SearchInput
          aria-label="Search reports"
          data-list-search=""
          onChange={(event) => setText(event.target.value)}
          placeholder="Search reports"
          type="search"
          value={text}
          wrapperClassName="w-full sm:w-72"
        />
      }
      title="Reports"
    >
      <div className="grid min-w-0 gap-3 md:grid-cols-[12rem_minmax(0,1fr)] md:gap-6">
        <nav
          aria-label="Report categories"
          className="flex min-w-0 gap-1 max-md:overflow-x-auto max-md:pb-1 max-md:[scrollbar-width:none] md:sticky md:top-4 md:flex-col md:self-start"
        >
          {VIEWS.map(({ id, label, icon: Icon }) => {
            const active = !searching && current === id
            return (
              <Button
                aria-current={active ? 'page' : undefined}
                className={cn(
                  'shrink-0 justify-start font-normal text-muted-foreground',
                  active &&
                    'bg-accent font-medium text-accent-foreground hover:bg-accent',
                )}
                key={id}
                onClick={() => {
                  setText('')
                  onViewChange(id === 'all' ? undefined : id)
                }}
                size="lg"
                type="button"
                variant="ghost"
              >
                <Icon data-icon="inline-start" />
                {label}
              </Button>
            )
          })}
        </nav>
        {isEmpty ? (
          <div className="rounded-lg border bg-card">
            <Empty className="py-12">
              <EmptyHeader>
                <EmptyMedia variant="icon">
                  {searching ? <SearchXIcon /> : <StarIcon />}
                </EmptyMedia>
                <EmptyTitle>
                  {searching
                    ? 'No report by that name'
                    : current === 'favourites'
                      ? 'No favourites yet'
                      : 'No reports opened yet'}
                </EmptyTitle>
              </EmptyHeader>
              <EmptyContent>
                <Button
                  onClick={() => {
                    setText('')
                    onViewChange(undefined)
                  }}
                  type="button"
                  variant="outline"
                >
                  All reports
                </Button>
              </EmptyContent>
            </Empty>
          </div>
        ) : (
          <div className="flex min-w-0 flex-col gap-5">
            {groups.map((group) => (
              <section className="flex flex-col gap-2" key={group.title}>
                <h2 className="text-sm font-semibold">{group.title}</h2>
                <ul className="grid overflow-hidden rounded-lg border bg-card lg:grid-cols-2">
                  {group.reports.map((report) => (
                    <li
                      className="-mb-px flex min-w-0 items-center gap-1 border-b pl-1.5 transition-colors duration-(--duration-fast) hover:bg-muted/50 lg:odd:border-r"
                      key={report.id}
                    >
                      <FavouriteButton
                        onToggle={() => {
                          if (companyId) {
                            setFavourites(toggleFavourite(companyId, report.id))
                          }
                        }}
                        selected={favourites.includes(report.id)}
                        title={report.title}
                      />
                      <Link
                        className="flex min-h-12 min-w-0 flex-1 flex-col justify-center rounded-sm py-1.5 pr-3 outline-none focus-visible:ring-2 focus-visible:ring-ring/30"
                        params={{ report: report.id }}
                        to="/app/reports/$report"
                      >
                        <span className="truncate text-sm font-medium">
                          {report.title}
                        </span>
                        {report.accountingName ? (
                          <span className="truncate text-xs text-muted-foreground">
                            {report.accountingName}
                          </span>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </div>
    </WorkspacePage>
  )
}
