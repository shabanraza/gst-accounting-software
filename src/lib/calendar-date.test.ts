import { expect, it } from 'vitest'

import { indiaCalendarDate } from '#/lib/calendar-date.ts'

it('turns the day over at midnight in India', () => {
  expect(indiaCalendarDate(new Date('2026-03-31T18:29:59Z'))).toBe('2026-03-31')
  expect(indiaCalendarDate(new Date('2026-03-31T18:30:00Z'))).toBe('2026-04-01')
})
