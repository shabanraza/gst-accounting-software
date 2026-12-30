import { createFileRoute, Link } from '@tanstack/react-router'
import { skipToken, useQuery } from '@tanstack/react-query'
import { DownloadIcon, ExternalLinkIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { AuditLogViewer } from '#/features/audit/components/audit-log-viewer.tsx'
import { CompanyProfilePanel } from '#/features/companies/components/company-profile-panel.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { ProductUpdatesCard } from '#/features/product-updates/components/product-updates-card.tsx'
import { CompanySettingsPanel } from '#/features/settings/components/company-settings-panel.tsx'
import { TeamMembersPanel } from '#/features/team/components/team-members-panel.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'

export const Route = createFileRoute('/app/settings')({
  component: SettingsRoute,
})

function SettingsRoute() {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()

  const exportQuery = useQuery({
    ...trpc.reports.accountantExport.queryOptions(
      companyId ? { companyId } : skipToken,
    ),
    enabled: false,
  })

  async function downloadBackup() {
    if (!companyId) return
    const data = await exportQuery.refetch()
    if (!data.data) return
    const blob = new Blob([JSON.stringify(data.data, null, 2)], {
      type: 'application/json',
    })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = `company-backup-${companyId}.json`
    anchor.click()
    URL.revokeObjectURL(url)
  }

  return (
    <WorkspacePage
      description="Bills, stock, numbering, company profile and team."
      title="Settings"
    >
      <CompanySettingsPanel />
      <div className="grid gap-4 md:grid-cols-2">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Backup export</CardTitle>
            <CardDescription>
              Download trial balance, sales, and purchases as JSON.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button
              disabled={!companyId || !isReady || exportQuery.isFetching}
              onClick={() => void downloadBackup()}
              type="button"
              variant="outline"
            >
              <DownloadIcon data-icon="inline-start" />
              Download company backup
            </Button>
          </CardContent>
        </Card>
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Privacy and data</CardTitle>
            <CardDescription>
              Public policy and account deletion request links for store
              compliance.
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
            <Button asChild type="button" variant="outline">
              <Link to="/privacy">
                Privacy policy
                <ExternalLinkIcon data-icon="inline-end" />
              </Link>
            </Button>
            <Button asChild type="button" variant="outline">
              <Link to="/data-deletion">
                Data deletion
                <ExternalLinkIcon data-icon="inline-end" />
              </Link>
            </Button>
          </CardContent>
        </Card>
        <ProductUpdatesCard />
      </div>
      <CompanyProfilePanel />
      <TeamMembersPanel />
      <AuditLogViewer />
    </WorkspacePage>
  )
}
