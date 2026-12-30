import { describe, expect, test } from 'vitest'

import {
  OLD_REPORT_TABS,
  REPORT_CATALOG,
  catalogReport,
  searchReports,
} from '#/features/reports/report-catalog.ts'
import { REPORT_IDS } from '#/features/reports/report-specs.ts'

describe('report catalogue', () => {
  test('lists every report once', () => {
    const ids = REPORT_CATALOG.map((report) => report.id)
    expect(new Set(ids).size).toBe(ids.length)
    for (const id of REPORT_IDS) expect(ids).toContain(id)
  })

  test('old report links still lead to a report', () => {
    for (const id of Object.values(OLD_REPORT_TABS)) {
      expect(catalogReport(id), id).toBeDefined()
    }
  })

  test('finds a report by its plain, accounting or everyday name', () => {
    const find = (text: string) =>
      searchReports(REPORT_CATALOG, text).map((report) => report.id)
    expect(find('ageing')).toEqual(['late-payments'])
    expect(find('udhaar')).toEqual(['party-balances'])
    expect(find('profit item')).toContain('item-profit')
    expect(find('nothing like this')).toEqual([])
    expect(find(' ')).toHaveLength(REPORT_CATALOG.length)
  })
})
