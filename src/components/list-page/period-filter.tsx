import { CalendarDaysIcon } from 'lucide-react'

import { DatePicker } from '#/components/ui/date-picker.tsx'
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { PERIOD_PRESETS, periodLabel, resolvePeriod } from '#/lib/list-period.ts'
import type { ListPeriod, PeriodPreset } from '#/lib/list-period.ts'

/** Period picker for a list: presets on the April to March year, or own dates. */
export function PeriodFilter({
  value,
  onChange,
  today = localCalendarDate(),
}: {
  value: ListPeriod
  today?: string
  onChange: (period: ListPeriod) => void
}) {
  return (
    <div className="flex flex-wrap items-center gap-2">
      <Select
        onValueChange={(next) => {
          const preset = next as PeriodPreset
          onChange(
            preset === 'custom'
              ? {
                  preset,
                  startDate:
                    resolvePeriod(value, today).startDate ??
                    resolvePeriod({ preset: 'this_month' }, today).startDate,
                  endDate: resolvePeriod(value, today).endDate ?? today,
                }
              : { preset },
          )
        }}
        value={value.preset}
      >
        <SelectTrigger aria-label="Period" className="gap-1.5">
          <CalendarDaysIcon className="text-muted-foreground" />
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          <SelectGroup>
            {PERIOD_PRESETS.map((preset) => (
              <SelectItem key={preset} value={preset}>
                {preset === 'custom'
                  ? 'Custom dates'
                  : periodLabel({ preset }, today)}
              </SelectItem>
            ))}
          </SelectGroup>
        </SelectContent>
      </Select>
      {value.preset === 'custom' ? (
        <div className="flex items-center gap-1.5">
          <DatePicker
            formatValue={formatMediumDate}
            onChange={(startDate) => onChange({ ...value, startDate })}
            placeholder="From"
            value={value.startDate ?? ''}
            variant="toolbar"
          />
          <span className="text-xs text-muted-foreground">to</span>
          <DatePicker
            formatValue={formatMediumDate}
            onChange={(endDate) => onChange({ ...value, endDate })}
            placeholder="To"
            value={value.endDate ?? ''}
            variant="toolbar"
          />
        </div>
      ) : null}
    </div>
  )
}
