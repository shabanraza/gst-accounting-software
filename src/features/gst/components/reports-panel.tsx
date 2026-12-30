import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { DownloadIcon, FileBarChartIcon } from 'lucide-react'
import { toast } from 'sonner'

import { Badge } from '#/components/ui/badge.tsx'
import { gstReconciliationBadgeIntent } from '#/lib/badge-intent.ts'
import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Textarea } from '#/components/ui/textarea.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { requireTrimmed, requireWorkspace } from '#/lib/form-validation.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { Label } from '#/components/ui/label.tsx'
import { currentGstMonthPeriod } from '#/lib/gst-period.ts'
import { Gstr1Sections } from '#/features/gst/components/gstr1-sections.tsx'
import { Gstr3bSections } from '#/features/gst/components/gstr3b-sections.tsx'
import { ReturnPeriodFields } from '#/features/gst/components/return-period-fields.tsx'
import { parseGstr1PortalJson } from '#/features/gst/gstr1-portal-parser.ts'
import type { Gstr1ReconciliationReport } from '#/features/gst/gstr1-reconciliation-service.ts'
import { parseGstr2bPortalJson } from '#/features/gst/gstr2b-portal-parser.ts'
import { storeGstr2bPurchasePrefill } from '#/features/gst/gstr2b-purchase-prefill.ts'
import type { Gstr2bItcStatus } from '#/features/gst/gst-reconciliation-store.ts'
import type {
  Gstr2bReconciliationReport,
  Gstr2bRow,
} from '#/features/gst/gstr2b-reconciliation-service.ts'
import type { Gstr3bWorkingReport } from '#/features/gst/gstr3b-working-service.ts'
import type { FilingReportId } from '#/features/reports/report-catalog.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { TallyExportButton } from '#/features/exports/components/tally-export-button.tsx'

/** GST returns and the files an accountant asks for. */
export function ReportsPanel({ report }: { report: FilingReportId }) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const navigate = useNavigate()
  const { companyId, company, isReady } = useWorkspace()
  const defaultReconPeriod = React.useMemo(() => currentGstMonthPeriod(), [])
  const [reconPeriodStart, setReconPeriodStart] = React.useState(
    defaultReconPeriod.periodStart,
  )
  const [reconPeriodEnd, setReconPeriodEnd] = React.useState(
    defaultReconPeriod.periodEnd,
  )
  const [gstr2bText, setGstr2bText] = React.useState('')
  const [gstr2bPortalRows, setGstr2bPortalRows] = React.useState<
    Array<Gstr2bRow>
  >([])
  const [gstr2bReport, setGstr2bReport] =
    React.useState<Gstr2bReconciliationReport | null>(null)
  const [gstr3bWorking, setGstr3bWorking] =
    React.useState<Gstr3bWorkingReport | null>(null)
  const [gstr1ReconText, setGstr1ReconText] = React.useState('')
  const [gstr1ReconReport, setGstr1ReconReport] =
    React.useState<Gstr1ReconciliationReport | null>(null)
  // Businesses without a GSTIN issue bills of supply and file no GSTR-1.
  const hasGstin = Boolean(company?.gstin)

  const gstr1Query = useQuery({
    ...trpc.reports.gstr1.queryOptions(
      companyId && isReady
        ? {
            companyId,
            companyStateCode: company?.stateCode ?? '27',
            periodStart: reconPeriodStart,
            periodEnd: reconPeriodEnd,
          }
        : skipToken,
    ),
    enabled: report === 'gstr-1' && hasGstin,
  })
  const gstr3bQuery = useQuery({
    ...trpc.reports.gstr3b.queryOptions(
      companyId && isReady
        ? {
            companyId,
            companyStateCode: company?.stateCode ?? '27',
            periodStart: reconPeriodStart,
            periodEnd: reconPeriodEnd,
          }
        : skipToken,
    ),
    enabled: report === 'gstr-3b',
  })
  const exportQuery = useQuery({
    ...trpc.reports.accountantExport.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
    enabled: report === 'accountant-files',
  })

  const [gstr2bLoading, setGstr2bLoading] = React.useState(false)
  const gstr2bItcMutation = useMutation(
    trpc.reports.setGstr2bItcDecision.mutationOptions(),
  )
  const gstr3bWorkingMutation = useMutation(
    trpc.reports.gstr3bWorking.mutationOptions(),
  )
  const gstr1ReconMutation = useMutation(
    trpc.reports.gstr1Reconciliation.mutationOptions(),
  )

  async function refreshGstr2bReport(portalRows: Array<Gstr2bRow>) {
    if (!companyId) return null
    setGstr2bLoading(true)
    try {
      const matched = await queryClient.fetchQuery(
        trpc.reports.gstr2bReconciliation.queryOptions({
          companyId,
          companyStateCode: company?.stateCode ?? '27',
          periodStart: reconPeriodStart,
          periodEnd: reconPeriodEnd,
          portalRows,
        }),
      )
      setGstr2bReport(matched)
      const working = await gstr3bWorkingMutation.mutateAsync({
        companyId,
        companyStateCode: company?.stateCode ?? '27',
        periodStart: reconPeriodStart,
        periodEnd: reconPeriodEnd,
        portalRows,
      })
      setGstr3bWorking(working)
      return matched
    } finally {
      setGstr2bLoading(false)
    }
  }

  async function readFileInto(
    event: React.ChangeEvent<HTMLInputElement>,
    setText: (text: string) => void,
  ) {
    const file = event.target.files?.[0]
    if (!file) return
    try {
      setText(await file.text())
    } catch {
      toast.error('Could not read the uploaded file')
    } finally {
      event.target.value = ''
    }
  }

  async function runGstr2bReconciliation() {
    if (!requireWorkspace(companyId)) return
    if (!requireTrimmed(gstr2bText, 'GSTR-2B portal data')) return
    try {
      const portalRows = parseGstr2bPortalJson(gstr2bText)
      setGstr2bPortalRows(portalRows)
      await refreshGstr2bReport(portalRows)
    } catch (err) {
      toastActionError(err, 'GSTR-2B reconciliation failed')
    }
  }

  async function setGstr2bItcStatus(rowKey: string, status: Gstr2bItcStatus) {
    if (!requireWorkspace(companyId) || gstr2bPortalRows.length === 0) return
    try {
      await gstr2bItcMutation.mutateAsync({
        companyId,
        companyStateCode: company?.stateCode ?? '27',
        periodStart: reconPeriodStart,
        periodEnd: reconPeriodEnd,
        rowKey,
        status,
        portalRows: gstr2bPortalRows,
      })
      await refreshGstr2bReport(gstr2bPortalRows)
    } catch (err) {
      toastActionError(err, 'Could not update ITC decision')
    }
  }

  async function runGstr1Reconciliation() {
    if (!requireWorkspace(companyId)) return
    if (!requireTrimmed(gstr1ReconText, 'GSTR-1 file')) return
    try {
      const portalRows = parseGstr1PortalJson(gstr1ReconText)
      const matched = await gstr1ReconMutation.mutateAsync({
        companyId,
        periodStart: reconPeriodStart,
        periodEnd: reconPeriodEnd,
        portalRows,
      })
      setGstr1ReconReport(matched)
    } catch (err) {
      toastActionError(err, 'Could not compare GSTR-1')
    }
  }

  function saveJsonFile(text: string, fileName: string) {
    const blob = new Blob([text], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = fileName
    anchor.click()
    URL.revokeObjectURL(url)
  }

  function downloadExport() {
    if (!requireWorkspace(companyId) || !exportQuery.data) return
    saveJsonFile(
      JSON.stringify(exportQuery.data, null, 2),
      `accountant-export-${companyId}.json`,
    )
  }

  async function downloadGstr1Json() {
    if (!requireWorkspace(companyId) || !company?.gstin) return
    try {
      const json = await queryClient.fetchQuery(
        trpc.reports.gstr1Json.queryOptions({
          companyId,
          companyStateCode: company.stateCode,
          companyGstin: company.gstin,
          periodStart: reconPeriodStart,
          periodEnd: reconPeriodEnd,
        }),
      )
      const fp = reconPeriodEnd.slice(5, 7) + reconPeriodEnd.slice(0, 4)
      saveJsonFile(json, `GSTR1_${company.gstin}_${fp}.json`)
    } catch (error) {
      toastActionError(error, 'Could not prepare the GSTR-1 file')
    }
  }

  return (
    <>
      {report === 'gstr-1' ? (
        <div className="flex flex-col gap-4">
          {company && !hasGstin ? (
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-base">
                  <FileBarChartIcon className="size-4 text-muted-foreground" />
                  No GSTR-1 for this company
                </CardTitle>
                <CardDescription>
                  {company.tradeName || company.legalName} has no GSTIN, so it
                  issues bills of supply and does not file GSTR-1.
                </CardDescription>
              </CardHeader>
            </Card>
          ) : (
            <>
              <Card>
                <CardHeader>
                  <CardTitle className="flex items-center gap-2 text-base">
                    <FileBarChartIcon className="size-4 text-muted-foreground" />
                    GSTR-1 summary
                  </CardTitle>
                  <CardDescription>
                    Net taxable{' '}
                    {formatInr(gstr1Query.data?.totalTaxableValue ?? 0)}
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-wrap items-end gap-3">
                  <ReturnPeriodFields
                    onPeriodEndChange={setReconPeriodEnd}
                    onPeriodStartChange={setReconPeriodStart}
                    periodEnd={reconPeriodEnd}
                    periodStart={reconPeriodStart}
                  />
                  <Button
                    disabled={!gstr1Query.data}
                    onClick={downloadGstr1Json}
                    type="button"
                    variant="outline"
                  >
                    <DownloadIcon data-icon="inline-start" />
                    Download JSON
                  </Button>
                </CardContent>
              </Card>
              <Gstr1Sections report={gstr1Query.data} />
              <Card>
                <CardHeader>
                  <CardTitle className="text-base">
                    Match with filed GSTR-1
                  </CardTitle>
                  <CardDescription>
                    Compare the GSTR-1 you filed on the GST portal with your
                    sales invoices for the same period
                  </CardDescription>
                </CardHeader>
                <CardContent className="flex flex-col gap-4">
                  <div className="flex flex-col gap-1.5">
                    <Label htmlFor="gstr1-file">
                      GSTR-1 file from the GST portal
                    </Label>
                    <Input
                      accept=".json"
                      id="gstr1-file"
                      onChange={(event) =>
                        readFileInto(event, setGstr1ReconText)
                      }
                      type="file"
                    />
                  </div>
                  <Textarea
                    aria-label="GSTR-1 JSON"
                    className="min-h-32 font-mono text-xs"
                    onChange={(event) => setGstr1ReconText(event.target.value)}
                    placeholder="Or paste the GSTR-1 JSON here"
                    value={gstr1ReconText}
                  />
                  <Button
                    disabled={!companyId || gstr1ReconMutation.isPending}
                    onClick={runGstr1Reconciliation}
                    type="button"
                  >
                    Compare with books
                  </Button>
                  {gstr1ReconReport ? (
                    <>
                      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                        <div className="rounded-lg bg-muted/40 p-3">
                          <p className="text-xs text-muted-foreground">
                            Matched
                          </p>
                          <p className="text-lg font-semibold">
                            {gstr1ReconReport.summary.matchedCount}
                          </p>
                        </div>
                        <div className="rounded-lg bg-muted/40 p-3">
                          <p className="text-xs text-muted-foreground">
                            Mismatched
                          </p>
                          <p className="text-lg font-semibold">
                            {gstr1ReconReport.summary.mismatchedCount}
                          </p>
                        </div>
                        <div className="rounded-lg bg-muted/40 p-3">
                          <p className="text-xs text-muted-foreground">
                            Missing in books
                          </p>
                          <p className="text-lg font-semibold">
                            {gstr1ReconReport.summary.missingInBooksCount}
                          </p>
                        </div>
                        <div className="rounded-lg bg-muted/40 p-3">
                          <p className="text-xs text-muted-foreground">
                            Missing in GSTR-1
                          </p>
                          <p className="text-lg font-semibold">
                            {gstr1ReconReport.summary.missingInGstr1Count}
                          </p>
                        </div>
                      </div>
                      <Table>
                        <TableHeader>
                          <TableRow>
                            <TableHead>Invoice</TableHead>
                            <TableHead>GSTIN</TableHead>
                            <TableHead>Taxable (books)</TableHead>
                            <TableHead>GSTR-1 taxable</TableHead>
                            <TableHead>Status</TableHead>
                          </TableRow>
                        </TableHeader>
                        <TableBody>
                          {gstr1ReconReport.rows.map((row) => (
                            <TableRow key={row.rowKey}>
                              <TableCell className="font-medium">
                                {row.invoiceNumber}
                              </TableCell>
                              <TableCell className="font-mono text-xs">
                                {row.customerGstin ?? '—'}
                              </TableCell>
                              <TableCell>
                                {row.bookTaxableAmount
                                  ? formatInr(row.bookTaxableAmount)
                                  : '—'}
                              </TableCell>
                              <TableCell>
                                {row.portalTaxableAmount
                                  ? formatInr(row.portalTaxableAmount)
                                  : '—'}
                              </TableCell>
                              <TableCell>
                                <Badge
                                  variant={gstReconciliationBadgeIntent(
                                    row.status,
                                  )}
                                >
                                  {row.status.replaceAll('_', ' ')}
                                </Badge>
                              </TableCell>
                            </TableRow>
                          ))}
                        </TableBody>
                      </Table>
                    </>
                  ) : null}
                </CardContent>
              </Card>
            </>
          )}
        </div>
      ) : null}

      {report === 'gstr-3b' ? (
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <FileBarChartIcon className="size-4 text-muted-foreground" />
                GSTR-3B summary
              </CardTitle>
              <CardDescription>
                Net payable {formatInr(gstr3bQuery.data?.netGstPayable ?? 0)}
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap items-end gap-3">
              <ReturnPeriodFields
                onPeriodEndChange={setReconPeriodEnd}
                onPeriodStartChange={setReconPeriodStart}
                periodEnd={reconPeriodEnd}
                periodStart={reconPeriodStart}
              />
            </CardContent>
          </Card>
          <Gstr3bSections report={gstr3bQuery.data} />
          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Output GST</CardDescription>
                <CardTitle className="text-2xl">
                  {formatInr(gstr3bQuery.data?.outputGst ?? 0)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Input GST / ITC (books)</CardDescription>
                <CardTitle className="text-2xl">
                  {formatInr(gstr3bQuery.data?.inputGst ?? 0)}
                </CardTitle>
              </CardHeader>
            </Card>
            <Card>
              <CardHeader className="pb-2">
                <CardDescription>Net payable (books ITC)</CardDescription>
                <CardTitle className="text-2xl">
                  {formatInr(gstr3bQuery.data?.netGstPayable ?? 0)}
                </CardTitle>
              </CardHeader>
            </Card>
            {Number(gstr3bQuery.data?.reverseChargeTax ?? 0) > 0 ? (
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>
                    Reverse charge (pay in cash)
                  </CardDescription>
                  <CardTitle className="text-2xl">
                    {formatInr(gstr3bQuery.data?.reverseChargeTax ?? 0)}
                  </CardTitle>
                </CardHeader>
              </Card>
            ) : null}
          </div>
          {gstr3bWorking &&
          gstr3bWorking.periodStart === reconPeriodStart &&
          gstr3bWorking.periodEnd === reconPeriodEnd ? (
            <div className="grid gap-4 md:grid-cols-4">
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Accepted ITC (2B)</CardDescription>
                  <CardTitle className="text-2xl">
                    {formatInr(gstr3bWorking.acceptedInputGst)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Pending ITC</CardDescription>
                  <CardTitle className="text-2xl">
                    {formatInr(gstr3bWorking.pendingInputGst)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Rejected ITC</CardDescription>
                  <CardTitle className="text-2xl">
                    {formatInr(gstr3bWorking.rejectedInputGst)}
                  </CardTitle>
                </CardHeader>
              </Card>
              <Card>
                <CardHeader className="pb-2">
                  <CardDescription>Net payable (accepted ITC)</CardDescription>
                  <CardTitle className="text-2xl">
                    {formatInr(gstr3bWorking.netGstPayableWithAcceptedItc)}
                  </CardTitle>
                </CardHeader>
              </Card>
            </div>
          ) : null}
        </div>
      ) : null}

      {report === 'gstr-2b' ? (
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">
                GSTR-2B reconciliation
              </CardTitle>
              <CardDescription>
                Upload the GSTR-2B file from the GST portal and match it with
                your purchase bills period, and accept or reject ITC before
                filing GSTR-3B
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="flex flex-wrap items-end gap-3">
                <ReturnPeriodFields
                  onPeriodEndChange={setReconPeriodEnd}
                  onPeriodStartChange={setReconPeriodStart}
                  periodEnd={reconPeriodEnd}
                  periodStart={reconPeriodStart}
                />
              </div>
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="gstr2b-file">Portal file</Label>
                <Input
                  accept=".json,.csv,.txt"
                  id="gstr2b-file"
                  onChange={(event) => readFileInto(event, setGstr2bText)}
                  type="file"
                />
              </div>
              <Textarea
                className="min-h-40 font-mono text-xs"
                onChange={(event) => setGstr2bText(event.target.value)}
                placeholder='[{"supplierGstin":"24AAAA...","supplierInvoiceNumber":"SB-1","invoiceDate":"2026-01-06","taxableAmount":"500.00","totalGstAmount":"90.00"}]'
                value={gstr2bText}
              />
              <div className="flex flex-wrap gap-2">
                <Button
                  disabled={!companyId || gstr2bLoading}
                  onClick={runGstr2bReconciliation}
                  type="button"
                >
                  Reconcile
                </Button>
              </div>
              {gstr2bReport ? (
                <>
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
                    <div className="rounded-lg bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">Matched</p>
                      <p className="text-lg font-semibold">
                        {gstr2bReport.summary.matchedCount}
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">
                        Mismatched
                      </p>
                      <p className="text-lg font-semibold">
                        {gstr2bReport.summary.mismatchedCount}
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">
                        Missing in books
                      </p>
                      <p className="text-lg font-semibold">
                        {gstr2bReport.summary.missingInBooksCount}
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">
                        Missing in 2B
                      </p>
                      <p className="text-lg font-semibold">
                        {gstr2bReport.summary.missingIn2bCount}
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">Conflicts</p>
                      <p className="text-lg font-semibold">
                        {gstr2bReport.summary.conflictCount}
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">2B ITC</p>
                      <p className="text-lg font-semibold">
                        {formatInr(gstr2bReport.summary.portalItcTotal)}
                      </p>
                    </div>
                    <div className="rounded-lg bg-muted/40 p-3">
                      <p className="text-xs text-muted-foreground">
                        Claimable ITC
                      </p>
                      <p className="text-lg font-semibold">
                        {formatInr(gstr2bReport.summary.claimableItcTotal)}
                      </p>
                    </div>
                  </div>
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead>Invoice</TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>GSTIN</TableHead>
                        <TableHead>GST (books)</TableHead>
                        <TableHead>2B GST</TableHead>
                        <TableHead>CGST / SGST / IGST (2B)</TableHead>
                        <TableHead>Status</TableHead>
                        <TableHead>ITC</TableHead>
                        <TableHead />
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {gstr2bReport.rows.map((row) => (
                        <TableRow key={row.rowKey}>
                          <TableCell className="font-medium">
                            {row.supplierInvoiceNumber}
                          </TableCell>
                          <TableCell>{row.invoiceDate ?? '—'}</TableCell>
                          <TableCell className="font-mono text-xs">
                            {row.supplierGstin ?? '—'}
                          </TableCell>
                          <TableCell>
                            {row.bookTotalGstAmount
                              ? formatInr(row.bookTotalGstAmount)
                              : '—'}
                          </TableCell>
                          <TableCell>
                            {row.portalTotalGstAmount
                              ? formatInr(row.portalTotalGstAmount)
                              : '—'}
                          </TableCell>
                          <TableCell className="text-xs">
                            {row.portalCgstAmount
                              ? `${formatInr(row.portalCgstAmount)} / ${formatInr(row.portalSgstAmount ?? 0)} / ${formatInr(row.portalIgstAmount ?? 0)}`
                              : '—'}
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={gstReconciliationBadgeIntent(row.status)}
                            >
                              {row.status.replaceAll('_', ' ')}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <Badge
                              variant={
                                row.itcStatus === 'accepted'
                                  ? 'default'
                                  : row.itcStatus === 'rejected'
                                    ? 'destructive'
                                    : 'secondary'
                              }
                            >
                              {row.itcStatus}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <div className="flex flex-wrap gap-1">
                              {row.status === 'matched' &&
                              row.portalTotalGstAmount ? (
                                <>
                                  <Button
                                    disabled={gstr2bItcMutation.isPending}
                                    onClick={() =>
                                      setGstr2bItcStatus(row.rowKey, 'accepted')
                                    }
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                  >
                                    Accept
                                  </Button>
                                  <Button
                                    disabled={gstr2bItcMutation.isPending}
                                    onClick={() =>
                                      setGstr2bItcStatus(row.rowKey, 'rejected')
                                    }
                                    size="sm"
                                    type="button"
                                    variant="outline"
                                  >
                                    Reject
                                  </Button>
                                </>
                              ) : null}
                              {row.status === 'missing_in_books' ? (
                                <Button
                                  onClick={() => {
                                    storeGstr2bPurchasePrefill({
                                      supplierGstin:
                                        row.supplierGstin ?? undefined,
                                      supplierBillNumber:
                                        row.supplierInvoiceNumber,
                                      billDate: row.invoiceDate ?? undefined,
                                      taxableAmount:
                                        row.portalTaxableAmount ?? undefined,
                                    })
                                    void navigate({ to: '/app/purchases/new' })
                                  }}
                                  size="sm"
                                  type="button"
                                  variant="outline"
                                >
                                  Create bill
                                </Button>
                              ) : null}
                            </div>
                          </TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </>
              ) : null}
            </CardContent>
          </Card>
        </div>
      ) : null}

      {report === 'accountant-files' ? (
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Accountant export</CardTitle>
              <CardDescription>
                Trial balance, sales invoices, and purchase bills as JSON
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                <div className="rounded-lg bg-muted/40 p-4">
                  <p className="text-xs text-muted-foreground">
                    Sales invoices
                  </p>
                  <p className="text-lg font-semibold">
                    {exportQuery.data?.salesInvoices.length ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/40 p-4">
                  <p className="text-xs text-muted-foreground">
                    Purchase bills
                  </p>
                  <p className="text-lg font-semibold">
                    {exportQuery.data?.purchaseBills.length ?? 0}
                  </p>
                </div>
                <div className="rounded-lg bg-muted/40 p-4">
                  <p className="text-xs text-muted-foreground">
                    Trial balance lines
                  </p>
                  <p className="text-lg font-semibold">
                    {exportQuery.data?.trialBalance.rows.length ?? 0}
                  </p>
                </div>
              </div>
              <Button
                className="w-fit"
                disabled={!exportQuery.data}
                onClick={downloadExport}
              >
                <DownloadIcon data-icon="inline-start" />
                Download for your accountant
              </Button>
            </CardContent>
          </Card>
          <TallyExportButton />
        </div>
      ) : null}
    </>
  )
}
