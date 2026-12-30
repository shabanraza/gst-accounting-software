import type { ReactNode } from 'react'

import { SearchInput } from '#/components/ui/search-input.tsx'
import { ScrollableTabsList } from '#/components/ui/scrollable-tabs-list.tsx'
import { Tabs, TabsTrigger } from '#/components/ui/tabs.tsx'

/** Status tabs, other filters and search on one line above a list. */
export function ListToolbar<TTab extends string>({
  tabs,
  tab,
  onTabChange,
  children,
  search,
  onSearchChange,
  searchPlaceholder = 'Search',
}: {
  tabs?: Array<{ value: TTab; label: string }>
  tab?: TTab
  onTabChange?: (value: TTab) => void
  /** Extra filters, such as `PeriodFilter` or `ActiveFilterChip`. */
  children?: ReactNode
  search?: string
  onSearchChange?: (value: string) => void
  searchPlaceholder?: string
}) {
  return (
    <div className="flex flex-col gap-2 lg:flex-row lg:items-center">
      <div className="flex min-w-0 flex-wrap items-center gap-2">
        {tabs ? (
          <Tabs
            className="max-w-full"
            onValueChange={(value) => onTabChange?.(value as TTab)}
            value={tab}
          >
            <ScrollableTabsList>
              {tabs.map((entry) => (
                <TabsTrigger key={entry.value} value={entry.value}>
                  {entry.label}
                </TabsTrigger>
              ))}
            </ScrollableTabsList>
          </Tabs>
        ) : null}
        {children}
      </div>
      {onSearchChange ? (
        <SearchInput
          aria-label={searchPlaceholder}
          data-list-search=""
          onChange={(event) => onSearchChange(event.target.value)}
          placeholder={searchPlaceholder}
          type="search"
          value={search ?? ''}
          wrapperClassName="w-full lg:ml-auto lg:max-w-xs"
        />
      ) : null}
    </div>
  )
}
