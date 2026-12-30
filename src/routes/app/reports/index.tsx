import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { ReportsCentre } from '#/features/reports/components/reports-centre.tsx'
import { OLD_REPORT_TABS } from '#/features/reports/report-catalog.ts'

const tabs = Object.keys(OLD_REPORT_TABS) as [
  keyof typeof OLD_REPORT_TABS,
  ...Array<keyof typeof OLD_REPORT_TABS>,
]
const searchSchema = z.object({
  view: z.string().max(40).optional().catch(undefined),
  /** Links from before each report had its own page. */
  tab: z.enum(tabs).optional().catch(undefined),
})

export const Route = createFileRoute('/app/reports/')({
  validateSearch: searchSchema,
  beforeLoad: ({ search }) => {
    if (search.tab) {
      throw redirect({
        to: '/app/reports/$report',
        params: { report: OLD_REPORT_TABS[search.tab] },
        replace: true,
      })
    }
  },
  component: ReportsRoute,
})

function ReportsRoute() {
  const { view } = Route.useSearch()
  const navigate = Route.useNavigate()
  return (
    <ReportsCentre
      onViewChange={(next) =>
        void navigate({ replace: true, search: { view: next } })
      }
      view={view}
    />
  )
}
