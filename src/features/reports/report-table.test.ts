import { describe, expect, test } from 'vitest'

import {
  formatCell,
  reportCsv,
  reportXlsx,
} from '#/features/reports/report-table.ts'

import type { ReportTable } from '#/features/reports/report-table.ts'

const table: ReportTable = {
  company: 'Asha & Sons',
  title: 'Sales',
  period: '1 May 2026 to 31 May 2026',
  columns: [
    { id: 'date', label: 'Date', kind: 'date' },
    { id: 'partyName', label: 'Party', kind: 'text' },
    { id: 'kind', label: 'Type', kind: 'kind' },
    { id: 'total', label: 'Sale total', kind: 'money' },
  ],
  sections: [
    {
      rows: [
        {
          date: '2026-05-02',
          partyName: '=cmd <b>',
          kind: 'sale_return',
          total: '-118.50',
        },
      ],
      total: { total: '-118.50' },
    },
  ],
}

describe('report files', () => {
  test('CSV holds labels, safe text and a total row', () => {
    expect(reportCsv(table)).toBe(
      '\uFEFFDate,Party,Type,Sale total\r\n' +
        `2026-05-02,"'=cmd <b>",Sale return,-118.50\r\n` +
        'Total,,,-118.50\r\n',
    )
  })

  test('the workbook stores amounts and dates as numbers', () => {
    const bytes = reportXlsx(table)
    // Files inside are not compressed, so the XML can be read straight out.
    const text = new TextDecoder().decode(bytes)
    expect(text.startsWith('PK')).toBe(true)
    expect(text).toContain('Asha &amp; Sons')
    expect(text).toContain('=cmd &lt;b&gt;')
    expect(text).toContain('<c r="A6" s="4"><v>46144</v></c>')
    expect(text).toContain('<c r="D6" s="2"><v>-118.50</v></c>')
    expect(text).toContain('<c r="D7" s="3"><v>-118.50</v></c>')
  })
})

test('formatCell writes each kind the Indian way and blanks as nothing', () => {
  expect(formatCell('money', '123456.7')).toBe('₹1,23,456.70')
  expect(formatCell('quantity', '1234.500')).toBe('1,234.5')
  expect(formatCell('percent', '12.50')).toBe('12.5%')
  expect(formatCell('kind', 'upi')).toBe('UPI')
  expect(formatCell('money', null)).toBe('')
})
