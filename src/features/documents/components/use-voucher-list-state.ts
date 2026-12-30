import * as React from 'react'

import { useDebouncedValue } from '#/hooks/use-debounced-value.ts'
import { localCalendarDate } from '#/lib/calendar-date.ts'
import { ALL_TIME, resolvePeriod } from '#/lib/list-period.ts'

export type VoucherTab = 'all' | 'Pending' | 'Part paid' | 'overdue' | 'Paid'

/** Status tab, period and search of a sale or purchase list. */
export function useVoucherListState(partyId?: string) {
  const [tab, setTab] = React.useState<VoucherTab>('all')
  const [period, setPeriod] = React.useState(ALL_TIME)
  const [search, setSearch] = React.useState('')
  const settledSearch = useDebouncedValue(search.trim())
  const today = localCalendarDate()

  /** Party, period and search: what the totals above the list cover. */
  const scope = {
    partyId,
    ...resolvePeriod(period, today),
    search: settledSearch || undefined,
  }

  return {
    today,
    tab,
    setTab,
    period,
    setPeriod,
    search,
    setSearch,
    scope,
    filter: {
      ...scope,
      paymentStatus: tab === 'all' || tab === 'overdue' ? undefined : tab,
      dueBefore: tab === 'overdue' ? today : undefined,
    },
    isFiltered: tab !== 'all' || period.preset !== 'all' || search !== '',
    clear: () => {
      setTab('all')
      setPeriod(ALL_TIME)
      setSearch('')
    },
  }
}
