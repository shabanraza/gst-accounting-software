import { NUMBER_KINDS, KIND_LABELS } from '#/features/reports/report-specs.ts'
import { toCsv } from '#/features/reports/report-csv.ts'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { ReportRow } from '#/features/reports/report-engine.ts'
import type { CellKind, ReportColumn } from '#/features/reports/report-specs.ts'

/** What a report puts in a file or on paper. */
export type ReportTable = {
  company: string
  title: string
  period: string
  columns: Array<Pick<ReportColumn, 'id' | 'label' | 'kind'>>
  sections: Array<{
    title?: string
    rows: Array<ReportRow>
    /** Totals by column id; the first column reads "Total". */
    total?: ReportRow
  }>
}

export const isNumber = (kind: CellKind) => NUMBER_KINDS.includes(kind)

export function formatCell(kind: CellKind, value: string | null | undefined) {
  if (!value) return ''
  switch (kind) {
    case 'money':
      return formatInr(value)
    case 'date':
      return formatMediumDate(value)
    case 'kind':
      return KIND_LABELS[value] ?? value
    case 'percent':
      return `${Number(value)}%`
    case 'quantity':
    case 'count':
      return Number(value).toLocaleString('en-IN', { maximumFractionDigits: 3 })
    case 'text':
      return value
  }
}

type SheetRow = { cells: Array<string>; style: 'body' | 'bold' }

function sheetRows({ columns, sections }: ReportTable): Array<SheetRow> {
  return sections.flatMap((section) => [
    ...(section.title
      ? [{ cells: [section.title], style: 'bold' as const }]
      : []),
    ...section.rows.map((row) => ({
      cells: columns.map(({ id, kind }) => {
        const value = row[id] ?? ''
        return kind === 'kind' ? formatCell(kind, value) : value
      }),
      style: 'body' as const,
    })),
    ...(section.total
      ? [
          {
            cells: columns.map(
              ({ id }, index) =>
                section.total?.[id] ?? (index === 0 ? 'Total' : ''),
            ),
            style: 'bold' as const,
          },
        ]
      : []),
  ])
}

export function reportCsv(table: ReportTable) {
  // The mark at the start makes Excel read rupee names and Hindi correctly.
  return (
    '\uFEFF' +
    toCsv(
      table.columns.map((column) => column.label),
      sheetRows(table).map((row) =>
        table.columns.map((_, index) => row.cells[index] ?? ''),
      ),
    )
  )
}

function escapeXml(text: string) {
  return (
    text
      // Control characters are not allowed in XML at all.
      // eslint-disable-next-line no-control-regex
      .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '')
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
  )
}

function columnName(index: number): string {
  const letter = String.fromCharCode(65 + (index % 26))
  return index < 26 ? letter : columnName(Math.floor(index / 26) - 1) + letter
}

/** Days since 30 Dec 1899, which is how a sheet stores a date. */
function dateSerial(value: string) {
  return Date.parse(`${value}T00:00:00Z`) / 86_400_000 + 25_569
}

/** Order of the cell formats in `STYLES`. */
const FORMAT = { text: 0, bold: 1, money: 2, moneyBold: 3, date: 4, title: 5 }

const STYLES = `<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="2"><numFmt numFmtId="164" formatCode="#,##0.00"/><numFmt numFmtId="165" formatCode="dd-mmm-yyyy"/></numFmts><fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="14"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="6"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="164" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="165" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`

function sheetXml(table: ReportTable) {
  const { columns } = table
  let rowNumber = 0
  const row = (cells: Array<string>) => {
    rowNumber += 1
    return `<row r="${rowNumber}">${cells.join('')}</row>`
  }
  const textCell = (index: number, value: string, style: number) =>
    value === ''
      ? ''
      : `<c r="${columnName(index)}${rowNumber + 1}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${escapeXml(value)}</t></is></c>`
  const numberCell = (index: number, value: string | number, style: number) =>
    `<c r="${columnName(index)}${rowNumber + 1}" s="${style}"><v>${value}</v></c>`

  const rows = [
    row([textCell(0, table.company, FORMAT.bold)]),
    row([textCell(0, table.title, FORMAT.title)]),
    row([textCell(0, table.period, FORMAT.text)]),
    row([]),
    row(columns.map(({ label }, index) => textCell(index, label, FORMAT.bold))),
    ...sheetRows(table).map(({ cells, style }) =>
      row(
        cells.map((value, index) => {
          const { kind } = columns[index]
          const bold = style === 'bold'
          if (isNumber(kind) && /^-?\d+(\.\d+)?$/.test(value)) {
            const plain = bold ? FORMAT.bold : FORMAT.text
            const money = bold ? FORMAT.moneyBold : FORMAT.money
            return numberCell(index, value, kind === 'money' ? money : plain)
          }
          if (kind === 'date' && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
            return numberCell(index, dateSerial(value), FORMAT.date)
          }
          return textCell(index, value, bold ? FORMAT.bold : FORMAT.text)
        }),
      ),
    ),
  ]
  const widths = columns
    .map(
      ({ kind }, index) =>
        `<col min="${index + 1}" max="${index + 1}" width="${kind === 'text' ? 28 : 16}" customWidth="1"/>`,
    )
    .join('')
  return `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${widths}</cols><sheetData>${rows.join('')}</sheetData></worksheet>`
}

const CRC_TABLE = Array.from({ length: 256 }, (_, index) => {
  let value = index
  for (let bit = 0; bit < 8; bit += 1) {
    value = value & 1 ? (value >>> 1) ^ 0xedb88320 : value >>> 1
  }
  return value >>> 0
})

function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 255] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

/** A zip with uncompressed files, which is all a workbook needs. */
function zip(files: Array<[string, string]>): Uint8Array<ArrayBuffer> {
  const encoder = new TextEncoder()
  const header = (
    signature: number,
    name: Uint8Array,
    data: Uint8Array,
    offset: number | null,
  ) => {
    const central = offset !== null
    const bytes = new Uint8Array((central ? 46 : 30) + name.length)
    const view = new DataView(bytes.buffer)
    const at = central ? 6 : 4
    view.setUint32(0, signature, true)
    if (central) view.setUint16(4, 20, true)
    view.setUint16(at, 20, true)
    // Names are UTF-8; the date is the earliest a zip can hold.
    view.setUint16(at + 2, 0x0800, true)
    view.setUint16(at + 8, 0x0021, true)
    view.setUint32(at + 10, crc32(data), true)
    view.setUint32(at + 14, data.length, true)
    view.setUint32(at + 18, data.length, true)
    view.setUint16(at + 22, name.length, true)
    if (central) view.setUint32(42, offset, true)
    bytes.set(name, central ? 46 : 30)
    return bytes
  }

  const local: Array<Uint8Array> = []
  const central: Array<Uint8Array> = []
  let offset = 0
  for (const [path, content] of files) {
    const name = encoder.encode(path)
    const data = encoder.encode(content)
    central.push(header(0x02014b50, name, data, offset))
    const head = header(0x04034b50, name, data, null)
    local.push(head, data)
    offset += head.length + data.length
  }
  const centralSize = central.reduce((size, part) => size + part.length, 0)
  const end = new Uint8Array(22)
  const view = new DataView(end.buffer)
  view.setUint32(0, 0x06054b50, true)
  view.setUint16(8, files.length, true)
  view.setUint16(10, files.length, true)
  view.setUint32(12, centralSize, true)
  view.setUint32(16, offset, true)

  const output = new Uint8Array(offset + centralSize + end.length)
  let position = 0
  for (const part of [...local, ...central, end]) {
    output.set(part, position)
    position += part.length
  }
  return output
}

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
const RELATIONS = 'http://schemas.openxmlformats.org/package/2006/relationships'
const OFFICE =
  'http://schemas.openxmlformats.org/officeDocument/2006/relationships'
const SHEET_TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml'

export function reportXlsx(table: ReportTable) {
  const sheetName = escapeXml(table.title.replace(/[[\]:*?/\\]/g, ' '))
  return zip(
    (
      [
        [
          '[Content_Types].xml',
          `<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${SHEET_TYPE}.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="${SHEET_TYPE}.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="${SHEET_TYPE}.styles+xml"/></Types>`,
        ],
        [
          '_rels/.rels',
          `<Relationships xmlns="${RELATIONS}"><Relationship Id="rId1" Type="${OFFICE}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
        ],
        [
          'xl/workbook.xml',
          `<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${OFFICE}"><sheets><sheet name="${sheetName.slice(0, 31)}" sheetId="1" r:id="rId1"/></sheets></workbook>`,
        ],
        [
          'xl/_rels/workbook.xml.rels',
          `<Relationships xmlns="${RELATIONS}"><Relationship Id="rId1" Type="${OFFICE}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${OFFICE}/styles" Target="styles.xml"/></Relationships>`,
        ],
        ['xl/styles.xml', STYLES],
        ['xl/worksheets/sheet1.xml', sheetXml(table)],
      ] satisfies Array<[string, string]>
    ).map(([path, content]) => [path, XML + content]),
  )
}
