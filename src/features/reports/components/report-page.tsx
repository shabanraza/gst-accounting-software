import { Link } from '@tanstack/react-router'
import { SearchXIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  Empty,
  EmptyContent,
  EmptyHeader,
  EmptyMedia,
  EmptyTitle,
} from '#/components/ui/empty.tsx'
import { ReportsPanel } from '#/features/gst/components/reports-panel.tsx'
import { AccountsReport } from '#/features/reports/components/accounts-report.tsx'
import { ReportFrame } from '#/features/reports/components/report-frame.tsx'
import { TableReport } from '#/features/reports/components/table-report.tsx'
import { catalogReport } from '#/features/reports/report-catalog.ts'
import { isReportId } from '#/features/reports/report-specs.ts'

import type { ReportSearchChange } from '#/features/reports/components/table-report.tsx'
import type { ReportSearch } from '#/features/reports/report-search.ts'

export function ReportPage({
  reportId,
  search,
  onChange,
}: {
  reportId: string
  search: ReportSearch
  onChange: ReportSearchChange
}) {
  const report = catalogReport(reportId)
  if (!report) {
    return (
      <Empty className="py-16">
        <EmptyHeader>
          <EmptyMedia variant="icon">
            <SearchXIcon />
          </EmptyMedia>
          <EmptyTitle>This report does not exist</EmptyTitle>
        </EmptyHeader>
        <EmptyContent>
          <Button asChild variant="outline">
            <Link to="/app/reports">All reports</Link>
          </Button>
        </EmptyContent>
      </Empty>
    )
  }

  const { id } = report
  if (isReportId(id)) {
    return (
      <TableReport
        id={id}
        onChange={onChange}
        report={report}
        search={search}
      />
    )
  }
  switch (id) {
    case 'gstr-1':
    case 'gstr-3b':
    case 'gstr-2b':
    case 'accountant-files':
      return (
        <ReportFrame report={report}>
          <ReportsPanel report={id} />
        </ReportFrame>
      )
    default:
      return (
        <AccountsReport
          id={id}
          onChange={onChange}
          report={report}
          search={search}
        />
      )
  }
}
