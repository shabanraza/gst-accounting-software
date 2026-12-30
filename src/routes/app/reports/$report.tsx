import { createFileRoute } from '@tanstack/react-router'

import { ReportPage } from '#/features/reports/components/report-page.tsx'
import { reportSearchSchema } from '#/features/reports/report-search.ts'

export const Route = createFileRoute('/app/reports/$report')({
  validateSearch: reportSearchSchema,
  component: ReportRoute,
})

function ReportRoute() {
  const { report } = Route.useParams()
  const search = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ReportPage
      key={report}
      onChange={(change) =>
        void navigate({
          replace: true,
          search: (current) => ({ ...current, ...change }),
        })
      }
      reportId={report}
      search={search}
    />
  )
}
