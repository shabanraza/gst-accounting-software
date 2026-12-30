import * as React from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { toast } from 'sonner'

import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import { Textarea } from '#/components/ui/textarea.tsx'
import { ScrollableTabsList } from '#/components/ui/scrollable-tabs-list.tsx'
import { Tabs, TabsTrigger } from '#/components/ui/tabs.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { requireTrimmed, requireWorkspace } from '#/lib/form-validation.ts'
import { parseBusyExport } from '#/features/imports/busy-format-parser.ts'
import { parseCsvRows } from '#/features/imports/csv-parser.ts'
import { readImportFile } from '#/features/imports/import-file-reader.ts'
import { parseTallyMasters } from '#/features/imports/tally-xml-parser.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { UploadIcon } from 'lucide-react'

type ImportMode = 'parties' | 'stock' | 'items' | 'openingBalances'
type ImportFormat = 'tally' | 'csv' | 'busy' | 'json'
type ImportOutcome = {
  summary: string
  errors: Array<{ rowNumber: number; messages: Array<string> }>
}

function countOf(count: number, noun: string) {
  return `${count} ${count === 1 ? noun : `${noun}s`}`
}

function importedText(
  report: { createdCount: number; skippedCount: number },
  one: string,
  many: string,
) {
  const imported = `${report.createdCount} ${report.createdCount === 1 ? one : many} imported`
  return report.skippedCount > 0
    ? `${imported}, ${report.skippedCount} skipped because the name is already in your list.`
    : `${imported}.`
}

const sampleTally = `<ENVELOPE>
  <LEDGER NAME="Party name"><PARENT>Sundry Debtors</PARENT></LEDGER>
  <STOCKITEM NAME="Item name"><BASEUNITS>Nos</BASEUNITS></STOCKITEM>
</ENVELOPE>`

const sampleParties = `[
  { "name": "Imported Retail", "partyType": "customer", "gstin": "27AAAAA0000A1Z5", "stateCode": "27" },
  { "name": "Imported Mill", "partyType": "supplier", "gstin": "24BBBBB0000B1Z5", "stateCode": "24" }
]`

const sampleStock = `[
  { "itemName": "Imported Cotton", "quantity": "100", "unit": "Meter", "rate": "80.00" }
]`

const sampleItems = `[
  { "name": "Imported Yarn", "hsn": "5205", "rate": "120.00", "unit": "Kg" }
]`

const sampleOpeningBalances = `[
  { "ledgerCode": "1000", "openingDebit": "5000.00", "openingCredit": "0.00" },
  { "ledgerCode": "3000", "openingDebit": "0.00", "openingCredit": "5000.00" }
]`

const sampleCsvParties = `name,partyType,gstin,stateCode
Imported Retail,customer,27AAAAA0000A1Z5,27
Imported Mill,supplier,24BBBBB0000B1Z5,24`

const sampleCsvStock = `itemName,quantity,unit,rate
Imported Cotton,100,Meter,80.00`

const sampleCsvItems = `name,hsn,rate,unit
Imported Yarn,5205,120.00,Kg`

const sampleBusyParties = `Account Name\tGST No.\tState\tAccount Type
Imported Retail\t27AAAAA0000A1Z5\tMaharashtra\tCustomer
Imported Mill\t24BBBBB0000B1Z5\tGujarat\tSupplier`

const sampleBusyItems = `Item Name\tHSN/SAC\tSale Rate\tUnit
Imported Yarn\t5205\t120.00\tKg`

export function ImportsPanel() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { company, companyId, ledgerBySystemKey } = useWorkspace()
  const [mode, setMode] = React.useState<ImportMode>('parties')
  const [format, setFormat] = React.useState<ImportFormat>('tally')
  const [jsonText, setJsonText] = React.useState('')
  const [result, setResult] = React.useState<ImportOutcome | null>(null)
  const [dryRunComplete, setDryRunComplete] = React.useState(false)
  const companyStateCode = company?.stateCode ?? '27'

  function parseRows(text: string): Array<Record<string, unknown>> {
    if (format === 'tally') {
      if (mode === 'openingBalances') {
        throw new Error('Tally import covers parties, items and opening stock')
      }
      const masters = parseTallyMasters(text, companyStateCode)
      return mode === 'parties'
        ? masters.parties
        : mode === 'items'
          ? masters.items
          : masters.stock
    }
    if (format === 'busy') {
      if (mode !== 'parties' && mode !== 'items') {
        throw new Error('BUSY format supports parties and items only')
      }
      return parseBusyExport(text, mode, companyStateCode)
    }
    // Excel and CSV party or item sheets rarely use our exact column names,
    // so match common headers (Tally templates, BUSY, plain CSV).
    if (format === 'csv' && (mode === 'parties' || mode === 'items')) {
      return parseBusyExport(text, mode, companyStateCode)
    }
    if (format === 'csv') {
      return parseCsvRows(text)
    }
    let rows: unknown
    try {
      rows = JSON.parse(text)
    } catch {
      throw new Error('This is not valid JSON. Choose the type of your file.')
    }
    if (!Array.isArray(rows)) throw new Error('The JSON must be a list of rows')
    return rows as Array<Record<string, unknown>>
  }

  function sampleTextFor(nextMode: ImportMode, nextFormat: ImportFormat) {
    if (nextFormat === 'tally') return sampleTally
    if (nextFormat === 'busy') {
      if (nextMode === 'parties') return sampleBusyParties
      if (nextMode === 'items') return sampleBusyItems
      return sampleCsvParties
    }
    if (nextFormat === 'csv') {
      if (nextMode === 'parties') return sampleCsvParties
      if (nextMode === 'stock') return sampleCsvStock
      if (nextMode === 'items') return sampleCsvItems
      return `ledgerCode,openingDebit,openingCredit
1000,5000.00,0.00
3000,0.00,5000.00`
    }
    if (nextMode === 'parties') return sampleParties
    if (nextMode === 'stock') return sampleStock
    if (nextMode === 'items') return sampleItems
    return sampleOpeningBalances
  }

  const dryRunParties = useMutation(
    trpc.imports.dryRunParties.mutationOptions(),
  )
  const commitParties = useMutation(
    trpc.imports.commitParties.mutationOptions(),
  )
  const dryRunStock = useMutation(
    trpc.imports.dryRunOpeningStock.mutationOptions(),
  )
  const commitStock = useMutation(
    trpc.imports.commitOpeningStock.mutationOptions(),
  )
  const dryRunItems = useMutation(trpc.imports.dryRunItems.mutationOptions())
  const commitItems = useMutation(trpc.imports.commitItems.mutationOptions())
  const dryRunOpeningBalances = useMutation(
    trpc.imports.dryRunOpeningBalances.mutationOptions(),
  )
  const commitOpeningBalances = useMutation(
    trpc.imports.commitOpeningBalances.mutationOptions(),
  )

  const importing =
    commitParties.isPending ||
    commitStock.isPending ||
    commitItems.isPending ||
    commitOpeningBalances.isPending

  async function handleFileUpload(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0]
    if (!file) return
    setResult(null)
    setDryRunComplete(false)
    try {
      setJsonText(await readImportFile(file))
      if (/\.xml$/i.test(file.name)) setFormat('tally')
      else if (/\.json$/i.test(file.name)) setFormat('json')
      else if (/\.(xlsx|csv|tsv)$/i.test(file.name) && format !== 'busy') {
        setFormat('csv')
      }
    } catch {
      toast.error('Could not read the selected file')
    } finally {
      event.target.value = ''
    }
  }

  async function handleDryRun() {
    setResult(null)
    setDryRunComplete(false)
    if (!requireTrimmed(jsonText, 'Import data')) return
    try {
      const rows = parseRows(jsonText)
      const report =
        mode === 'parties'
          ? await dryRunParties.mutateAsync({ rows: rows as never })
          : mode === 'stock'
            ? await dryRunStock.mutateAsync({ rows: rows as never })
            : mode === 'items'
              ? await dryRunItems.mutateAsync({ rows: rows as never })
              : await dryRunOpeningBalances.mutateAsync({ rows: rows as never })
      setDryRunComplete(report.errors.length === 0)
      setResult({
        summary:
          report.errors.length > 0
            ? `Fix ${countOf(report.errors.length, 'row')} before importing. ${report.validCount} ready.`
            : `${countOf(report.validCount, 'row')} ready to import.`,
        errors: report.errors,
      })
    } catch (err) {
      toastActionError(err, 'Could not check the file')
    }
  }

  function showReport(
    report: {
      createdCount: number
      skippedCount: number
      errors: ImportOutcome['errors']
    },
    one: string,
    many: string,
  ) {
    const failed = report.errors.length > 0
    const summary = failed
      ? `Nothing was imported. Fix ${countOf(report.errors.length, 'row')} first.`
      : importedText(report, one, many)
    setResult({ summary, errors: report.errors })
    if (failed) toast.error(summary)
    else toast.success(summary)
  }

  async function handleCommit() {
    if (!requireWorkspace(companyId)) return
    if (!dryRunComplete) {
      toast.error('Check the file and fix any problems before importing.')
      return
    }
    if (!requireTrimmed(jsonText, 'Import data')) return
    setResult(null)
    try {
      const rows = parseRows(jsonText)
      if (mode === 'parties') {
        if (
          !ledgerBySystemKey.customer_receivable ||
          !ledgerBySystemKey.supplier_payable
        ) {
          toast.error('Set up default accounts in Chart of accounts first.')
          return
        }
        const report = await commitParties.mutateAsync({
          companyId,
          rows: rows as never,
          receivableAccountId: ledgerBySystemKey.customer_receivable,
          payableAccountId: ledgerBySystemKey.supplier_payable,
        })
        await queryClient.invalidateQueries(trpc.parties.pathFilter())
        showReport(report, 'party', 'parties')
      } else if (mode === 'stock') {
        const report = await commitStock.mutateAsync({
          companyId,
          rows: rows as never,
          occurredOn: new Date().toISOString().slice(0, 10),
        })
        await queryClient.invalidateQueries({
          queryKey: trpc.inventory.listItems.queryKey({ companyId }),
        })
        await queryClient.invalidateQueries({
          queryKey: trpc.inventory.listStockBalances.queryKey({ companyId }),
        })
        showReport(report, 'opening stock row', 'opening stock rows')
      } else if (mode === 'items') {
        const report = await commitItems.mutateAsync({
          companyId,
          rows: rows as never,
        })
        await queryClient.invalidateQueries({
          queryKey: trpc.inventory.listItems.queryKey({ companyId }),
        })
        showReport(report, 'item', 'items')
      } else {
        const report = await commitOpeningBalances.mutateAsync({
          companyId,
          entryDate: new Date().toISOString().slice(0, 10),
          rows: rows as never,
        })
        showReport(report, 'opening balance', 'opening balances')
      }
      setDryRunComplete(false)
    } catch (err) {
      toastActionError(err, 'Import failed')
    }
  }

  return (
    <WorkspacePage
      description="Bring in parties, items, opening stock and opening balances from a file."
      title="Import"
    >
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <UploadIcon className="size-4 text-muted-foreground" />
              Import opening data
            </CardTitle>
            <CardDescription>
              Check the file first. Nothing is saved until you import.
            </CardDescription>
          </div>
          <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
            <Tabs
              onValueChange={(value) => {
                const next = value as ImportMode
                setMode(next)
                setResult(null)
                setDryRunComplete(false)
              }}
              value={mode}
            >
              <ScrollableTabsList>
                <TabsTrigger value="parties">Parties</TabsTrigger>
                <TabsTrigger value="stock">Opening stock</TabsTrigger>
                <TabsTrigger value="items">Items</TabsTrigger>
                <TabsTrigger value="openingBalances">
                  Opening balances
                </TabsTrigger>
              </ScrollableTabsList>
            </Tabs>
            <Tabs
              onValueChange={(value) => {
                setFormat(value as ImportFormat)
                setResult(null)
                setDryRunComplete(false)
              }}
              value={format}
            >
              <ScrollableTabsList>
                <TabsTrigger value="tally">Tally XML</TabsTrigger>
                <TabsTrigger value="csv">Excel / CSV</TabsTrigger>
                <TabsTrigger value="busy">BUSY/EZY</TabsTrigger>
                <TabsTrigger value="json">JSON</TabsTrigger>
              </ScrollableTabsList>
            </Tabs>
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4">
          <div className="flex flex-col gap-1.5">
            <Label htmlFor="import-file">Import file</Label>
            <Input
              accept=".xml,.xlsx,.csv,.tsv,.txt,.json"
              id="import-file"
              onChange={handleFileUpload}
              type="file"
            />
          </div>
          <Textarea
            className="min-h-48 font-mono text-xs"
            onChange={(event) => {
              setJsonText(event.target.value)
              setDryRunComplete(false)
            }}
            placeholder={sampleTextFor(mode, format)}
            value={jsonText}
          />
          <div className="flex flex-wrap gap-2">
            <Button onClick={handleDryRun} type="button" variant="outline">
              Check file
            </Button>
            <Button
              disabled={!companyId || importing}
              onClick={handleCommit}
              type="button"
            >
              {importing ? 'Importing…' : 'Import'}
            </Button>
          </div>
          {result ? (
            <div className="flex flex-col gap-2" role="status">
              <p className="text-sm font-medium">{result.summary}</p>
              {result.errors.length > 0 ? (
                <ul className="flex max-h-72 flex-col divide-y overflow-y-auto rounded-md border text-sm">
                  {result.errors.map((error) => (
                    <li
                      className="flex gap-3 px-3 py-2"
                      key={`${error.rowNumber}-${error.messages[0]}`}
                    >
                      {error.rowNumber > 0 ? (
                        <span className="w-16 shrink-0 text-muted-foreground tabular-nums">
                          Row {error.rowNumber}
                        </span>
                      ) : null}
                      <span className="min-w-0 text-destructive">
                        {error.messages.join('. ')}
                      </span>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </CardContent>
      </Card>
    </WorkspacePage>
  )
}
