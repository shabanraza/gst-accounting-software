import {
  currentFinancialYearStart,
  gstMonthEnd,
  gstMonthStart,
} from '#/lib/gst-period.ts'
import {
  formatMediumDate,
  localCalendarDate,
  parseCalendarDate,
} from '#/lib/calendar-date.ts'

export const PERIOD_PRESETS = [
  'all',
  'today',
  'this_week',
  'this_month',
  'last_month',
  'this_quarter',
  'this_fy',
  'last_fy',
  'custom',
] as const

export type PeriodPreset = (typeof PERIOD_PRESETS)[number]

export type ListPeriod = {
  preset: PeriodPreset
  /** Only read when the preset is `custom`. */
  startDate?: string
  endDate?: string
}

export type PeriodRange = { startDate?: string; endDate?: string }

export const ALL_TIME: ListPeriod = { preset: 'all' }

function months(year: number, firstMonth: number, count: number): PeriodRange {
  // Date rolls month 0 or 13 into the neighbouring year.
  const first = new Date(year, firstMonth - 1, 1)
  const last = new Date(year, firstMonth - 1 + count - 1, 1)
  return {
    startDate: gstMonthStart(first.getFullYear(), first.getMonth() + 1),
    endDate: gstMonthEnd(last.getFullYear(), last.getMonth() + 1),
  }
}

function financialYearStart(today: string, offset = 0) {
  return (
    Number(currentFinancialYearStart(parseCalendarDate(today)).slice(0, 4)) +
    offset
  )
}

/** Dates (inclusive) a period covers, on the April to March year. */
export function resolvePeriod(period: ListPeriod, today: string): PeriodRange {
  const [year, month] = today.split('-').map(Number)
  switch (period.preset) {
    case 'all':
      return {}
    case 'today':
      return { startDate: today, endDate: today }
    case 'this_week': {
      // Monday to Sunday.
      const day = parseCalendarDate(today)
      const monday = day.getDate() - ((day.getDay() + 6) % 7)
      return {
        startDate: localCalendarDate(new Date(year, month - 1, monday)),
        endDate: localCalendarDate(new Date(year, month - 1, monday + 6)),
      }
    }
    case 'this_month':
      return months(year, month, 1)
    case 'last_month':
      return months(year, month - 1, 1)
    case 'this_quarter':
      return months(year, month - ((month - 1) % 3), 3)
    case 'this_fy':
      return months(financialYearStart(today), 4, 12)
    case 'last_fy':
      return months(financialYearStart(today, -1), 4, 12)
    case 'custom': {
      const { startDate, endDate } = period
      return startDate && endDate && startDate > endDate
        ? { startDate: endDate, endDate: startDate }
        : { startDate, endDate }
    }
  }
}

function yearName(start: number) {
  return `${start}-${String((start + 1) % 100).padStart(2, '0')}`
}

export function periodLabel(period: ListPeriod, today: string): string {
  switch (period.preset) {
    case 'all':
      return 'All time'
    case 'today':
      return 'Today'
    case 'this_week':
      return 'This week'
    case 'this_month':
      return 'This month'
    case 'last_month':
      return 'Last month'
    case 'this_quarter':
      return 'This quarter'
    case 'this_fy':
      return `This year (${yearName(financialYearStart(today))})`
    case 'last_fy':
      return `Last year (${yearName(financialYearStart(today, -1))})`
    case 'custom': {
      const { startDate, endDate } = resolvePeriod(period, today)
      if (startDate && endDate) {
        return `${formatMediumDate(startDate)} to ${formatMediumDate(endDate)}`
      }
      if (startDate) return `From ${formatMediumDate(startDate)}`
      if (endDate) return `Up to ${formatMediumDate(endDate)}`
      return 'Custom dates'
    }
  }
}

/** "FY 2026-27" for the year that starts on this date. */
export function financialYearLabel(startDate: string) {
  const year = Number(startDate.slice(0, 4))
  return `FY ${year}-${String((year + 1) % 100).padStart(2, '0')}`
}
