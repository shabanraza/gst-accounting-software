import * as React from 'react'
import { createPortal } from 'react-dom'
import { Link } from '@tanstack/react-router'
import {
  ArrowLeftIcon,
  DownloadIcon,
  FileSpreadsheetIcon,
  FileTextIcon,
  PrinterIcon,
} from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { FavouriteButton } from '#/features/reports/components/favourite-button.tsx'
import {
  readFavourites,
  toggleFavourite,
  trackRecent,
} from '#/features/reports/report-preferences.ts'
import {
  formatCell,
  isNumber,
  reportCsv,
  reportXlsx,
} from '#/features/reports/report-table.ts'

import type { ReactNode } from 'react'
import type { CatalogReport } from '#/features/reports/report-catalog.ts'
import type { ReportTable } from '#/features/reports/report-table.ts'

/** What a report hands over for files and paper; the frame adds the names. */
export type ReportContent = Pick<ReportTable, 'columns' | 'sections'>

function saveFile(content: BlobPart, type: string, name: string) {
  const url = URL.createObjectURL(new Blob([content], { type }))
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = name
  anchor.click()
  URL.revokeObjectURL(url)
}

/** Title bar shared by every report: back, star, export and print. */
export function ReportFrame({
  report,
  period,
  load,
  children,
}: {
  report: CatalogReport
  /** Printed below the title, such as "1 May 2026 to 31 May 2026". */
  period?: string
  /** All rows of the report as filtered; unset while there is nothing. */
  load?: () => Promise<ReportContent>
  children: ReactNode
}) {
  const { companyId, company } = useWorkspace()
  const [favourite, setFavourite] = React.useState(false)
  const [paper, setPaper] = React.useState<ReportTable | null>(null)
  const [busy, setBusy] = React.useState(false)

  React.useEffect(() => {
    if (!companyId) return
    trackRecent(companyId, report.id)
    setFavourite(readFavourites(companyId).includes(report.id))
  }, [companyId, report.id])

  React.useEffect(() => {
    if (!paper) return
    const done = () => setPaper(null)
    window.addEventListener('afterprint', done, { once: true })
    window.print()
    return () => window.removeEventListener('afterprint', done)
  }, [paper])

  async function withTable(use: (table: ReportTable) => void) {
    if (!load) return
    setBusy(true)
    try {
      const content = await load()
      use({
        company: company?.tradeName || company?.legalName || '',
        title: report.title,
        period: period ?? '',
        ...content,
      })
    } catch (error) {
      toastActionError(error, 'Could not prepare the report')
    } finally {
      setBusy(false)
    }
  }

  const fileName = [report.title, period]
    .filter(Boolean)
    .join(' ')
    .replace(/[^\w ()-]+/g, '')
    .trim()
  const disabled = !load || busy

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col gap-3 overflow-x-hidden p-3 sm:gap-4 sm:p-4">
      <div
        className="flex min-w-0 flex-wrap items-center gap-2"
        data-ui="chrome"
      >
        <Button asChild size="icon-lg" variant="ghost">
          <Link to="/app/reports">
            <ArrowLeftIcon />
            <span className="sr-only">All reports</span>
          </Link>
        </Button>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex min-w-0 items-center gap-1">
            <h1 className="truncate text-lg font-semibold tracking-tight sm:text-xl">
              {report.title}
            </h1>
            <FavouriteButton
              onToggle={() => {
                if (!companyId) return
                setFavourite(
                  toggleFavourite(companyId, report.id).includes(report.id),
                )
              }}
              selected={favourite}
              title={report.title}
            />
          </div>
          {report.accountingName ? (
            <p className="truncate text-xs text-muted-foreground">
              {report.accountingName}
            </p>
          ) : null}
        </div>
        {report.id.startsWith('gstr-') ||
        report.id === 'accountant-files' ? null : (
          <div className="flex items-center gap-2">
            <Button
              aria-label="Print"
              disabled={disabled}
              onClick={() => void withTable(setPaper)}
              size="lg"
              type="button"
              variant="outline"
            >
              <PrinterIcon data-icon="inline-start" />
              <span className="max-sm:sr-only">Print</span>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button
                  aria-label="Download"
                  disabled={disabled}
                  size="lg"
                  type="button"
                  variant="outline"
                >
                  <DownloadIcon data-icon="inline-start" />
                  <span className="max-sm:sr-only">
                    {busy ? 'Preparing…' : 'Download'}
                  </span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem
                  onSelect={() =>
                    void withTable((table) =>
                      saveFile(
                        reportXlsx(table),
                        'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                        `${fileName}.xlsx`,
                      ),
                    )
                  }
                >
                  <FileSpreadsheetIcon />
                  Excel
                </DropdownMenuItem>
                <DropdownMenuItem
                  onSelect={() =>
                    void withTable((table) =>
                      saveFile(
                        reportCsv(table),
                        'text/csv;charset=utf-8',
                        `${fileName}.csv`,
                      ),
                    )
                  }
                >
                  <FileTextIcon />
                  CSV
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        )}
      </div>
      <div className="flex min-w-0 flex-col gap-3" data-ui="data">
        {children}
      </div>
      {paper
        ? createPortal(<ReportPaper table={paper} />, document.body)
        : null}
    </div>
  )
}

/** The report as printed: every row, black on white, whatever the theme. */
function ReportPaper({ table }: { table: ReportTable }) {
  const { columns, sections } = table
  const align = (kind: (typeof columns)[number]['kind']) =>
    isNumber(kind) ? 'px-1 py-1 text-right tabular-nums' : 'px-1 py-1 text-left'
  return (
    <div
      className="hidden bg-white p-2 text-[11px] text-black print:block"
      data-print-root=""
    >
      <p className="text-sm font-semibold">{table.company}</p>
      <h1 className="text-base font-semibold">{table.title}</h1>
      <p className="mb-3">{table.period}</p>
      <table className="w-full border-collapse">
        <thead>
          <tr className="border-b border-black">
            {columns.map((column) => (
              <th className={align(column.kind)} key={column.id}>
                {column.label}
              </th>
            ))}
          </tr>
        </thead>
        {sections.map((section, index) => (
          <tbody key={section.title ?? index}>
            {section.title ? (
              <tr>
                <th
                  className="px-1 pt-3 pb-1 text-left"
                  colSpan={columns.length}
                >
                  {section.title}
                </th>
              </tr>
            ) : null}
            {section.rows.map((row, rowIndex) => (
              <tr
                className="break-inside-avoid border-b border-black/15"
                key={row.id ?? rowIndex}
              >
                {columns.map(({ id, kind }) => (
                  <td className={align(kind)} key={id}>
                    {formatCell(kind, row[id])}
                  </td>
                ))}
              </tr>
            ))}
            {section.total ? (
              <tr className="border-t border-black font-semibold">
                {columns.map(({ id, kind }, columnIndex) => (
                  <td className={align(kind)} key={id}>
                    {formatCell(kind, section.total?.[id]) ||
                      (columnIndex === 0 ? 'Total' : '')}
                  </td>
                ))}
              </tr>
            ) : null}
          </tbody>
        ))}
      </table>
    </div>
  )
}
