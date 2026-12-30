/**
 * One CSV cell. A leading formula character is neutralised so a spreadsheet
 * shows text instead of running it; line breaks become spaces.
 */
function csvCell(raw: string) {
  const text = raw.replace(/\s*[\r\n]+\s*/g, ' ')
  const safe = /^[=+\-@]/.test(text) ? `'${text}` : text
  return /[",]/.test(safe) ? `"${safe.replaceAll('"', '""')}"` : safe
}

export function toCsv(rows: Array<Array<string>>): string {
  return rows.map((cells) => cells.map(csvCell).join(',')).join('\r\n')
}

/** Saves a CSV file that Excel opens with the right encoding. */
export function downloadCsvFile(name: string, csv: string) {
  const url = URL.createObjectURL(
    new Blob([String.fromCharCode(0xfeff), csv], {
      type: 'text/csv;charset=utf-8',
    }),
  )
  const link = document.createElement('a')
  link.href = url
  link.download = name.replace(/[^\w.-]+/g, '-').toLowerCase()
  link.click()
  URL.revokeObjectURL(url)
}
