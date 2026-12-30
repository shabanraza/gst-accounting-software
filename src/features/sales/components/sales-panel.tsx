import * as React from 'react'
import { Link } from '@tanstack/react-router'
import {
  skipToken,
  useInfiniteQuery,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  BanIcon,
  EyeIcon,
  PlusIcon,
  PencilIcon,
  PrinterIcon,
  Repeat2Icon,
  TruckIcon,
} from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '#/components/ui/alert-dialog.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import { SearchInput } from '#/components/ui/search-input.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { ScrollableTabsList } from '#/components/ui/scrollable-tabs-list.tsx'
import { Tabs, TabsTrigger } from '#/components/ui/tabs.tsx'
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from '#/components/ui/tooltip.tsx'
import { VoucherPreviewSheet } from '#/features/documents/components/voucher-preview-sheet.tsx'
import type { VoucherPreviewTarget } from '#/features/documents/components/voucher-preview-sheet.tsx'
import {
  nextVoucherListCursor,
  VOUCHER_LIST_PAGE_SIZE,
} from '#/features/documents/voucher-list-pagination.ts'
import { ActiveFilterChip } from '#/features/app-shell/components/active-filter-chip.tsx'
import { WorkspacePage } from '#/features/app-shell/components/workspace-page.tsx'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { resolveListFilter } from '#/features/app-shell/list-filter.ts'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { hasLaterSettlement } from '#/features/sales/sale-payments.ts'
import { RepeatInvoiceDialog } from '#/features/sales/components/repeat-invoice-dialog.tsx'
import { EWayBillDialog } from '#/features/eway-bill/components/eway-bill-dialog.tsx'
import type { EWayBillTarget } from '#/features/eway-bill/components/eway-bill-dialog.tsx'
import type { RepeatInvoiceTarget } from '#/features/sales/components/repeat-invoice-dialog.tsx'
import { formatInr } from '#/lib/format-inr.ts'
import {
  eWayBillStatusBadgeIntent,
  invoiceStatusBadgeIntent,
} from '#/lib/badge-intent.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

export function SalesPanel({
  partyId,
  onClearPartyFilter,
}: {
  partyId?: string
  onClearPartyFilter?: () => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, isReady } = useWorkspace()
  const [query, setQuery] = React.useState('')
  const [filter, setFilter] = React.useState<
    'all' | 'Paid' | 'Part paid' | 'Pending'
  >('all')
  const [previewTarget, setPreviewTarget] =
    React.useState<VoucherPreviewTarget | null>(null)
  const [previewOpen, setPreviewOpen] = React.useState(false)
  const [cancelTarget, setCancelTarget] = React.useState<{
    id: string
    invoiceNumber: string
  } | null>(null)
  const [repeatTarget, setRepeatTarget] =
    React.useState<RepeatInvoiceTarget | null>(null)
  const [eWayBillTarget, setEWayBillTarget] =
    React.useState<EWayBillTarget | null>(null)
  const partiesQuery = useQuery(
    trpc.parties.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const parties = partiesQuery.data ?? []
  const partyFilter = resolveListFilter(
    partyId,
    parties.map((party) => ({ id: party.id, label: party.name })),
    partiesQuery.isSuccess,
  )
  const salesQuery = useInfiniteQuery(
    trpc.sales.list.infiniteQueryOptions(
      companyId && isReady
        ? {
            companyId,
            limit: VOUCHER_LIST_PAGE_SIZE,
            partyId: partyFilter.id,
            paymentStatus: filter === 'all' ? undefined : filter,
            search: query.trim() || undefined,
          }
        : skipToken,
      {
        getNextPageParam: (lastPage) =>
          nextVoucherListCursor(
            lastPage,
            VOUCHER_LIST_PAGE_SIZE,
            (row) => row.invoiceDate,
          ),
      },
    ),
  )
  const cancelInvoiceMutation = useMutation({
    ...trpc.sales.cancelInvoice.mutationOptions(),
    onSuccess: () => {
      void queryClient.invalidateQueries({
        queryKey: trpc.sales.list.pathKey(),
      })
      void queryClient.invalidateQueries({
        queryKey: trpc.inventory.pathKey(),
      })
    },
    onError: (error) => {
      toastActionError(error, 'Failed to cancel invoice')
    },
  })
  const partyName = React.useMemo(() => {
    const map = new Map(
      (partiesQuery.data ?? []).map((party) => [party.id, party.name]),
    )
    return (id: string) => map.get(id) ?? id.slice(0, 8)
  }, [partiesQuery.data])

  const rows = salesQuery.data?.pages.flat() ?? []
  const invoiceIds = rows.slice(0, 500).map((row) => row.id)
  const eWayBillStatusQuery = useQuery(
    trpc.eWayBills.invoiceStatuses.queryOptions(
      companyId && isReady && invoiceIds.length > 0
        ? { companyId, invoiceIds }
        : skipToken,
    ),
  )
  const eWayBillStatuses = eWayBillStatusQuery.data ?? {}

  function openPreview(row: { id: string; invoiceNumber: string }) {
    setPreviewTarget({
      kind: 'sales',
      id: row.id,
      number: row.invoiceNumber,
    })
    setPreviewOpen(true)
  }

  return (
    <WorkspacePage
      actions={
        <Button asChild>
          <Link to="/app/sales/new">
            <PlusIcon data-icon="inline-start" />
            New sales invoice
          </Link>
        </Button>
      }
      description="Sales register from posted invoices."
      title="Sales"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex flex-wrap items-center gap-2">
            <Tabs
              onValueChange={(value) =>
                setFilter(value as 'all' | 'Paid' | 'Part paid' | 'Pending')
              }
              value={filter}
            >
              <ScrollableTabsList>
                <TabsTrigger value="all">All</TabsTrigger>
                <TabsTrigger value="Pending">Pending</TabsTrigger>
                <TabsTrigger value="Part paid">Part paid</TabsTrigger>
                <TabsTrigger value="Paid">Paid</TabsTrigger>
              </ScrollableTabsList>
            </Tabs>
            {partyFilter.id && onClearPartyFilter ? (
              <ActiveFilterChip
                label={partyFilter.label ?? partyName(partyFilter.id)}
                onClear={onClearPartyFilter}
              />
            ) : null}
          </div>
          <SearchInput
            className="w-full sm:max-w-xs"
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Search invoice or party"
            value={query}
            wrapperClassName="w-full max-w-sm"
          />
        </div>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead>Invoice</TableHead>
              <TableHead>Party</TableHead>
              <TableHead>Date</TableHead>
              <TableHead className="text-right">Taxable</TableHead>
              <TableHead className="text-right">Tax</TableHead>
              <TableHead className="text-right">Total</TableHead>
              <TableHead>Status</TableHead>
              <TableHead />
            </TableRow>
          </TableHeader>
          <TableBody>
            {salesQuery.isLoading ? (
              <TableRow>
                <TableCell
                  className="py-10 text-center text-muted-foreground"
                  colSpan={8}
                >
                  Loading sales…
                </TableCell>
              </TableRow>
            ) : rows.length === 0 ? (
              <TableRow>
                <TableCell
                  className="py-10 text-center text-muted-foreground"
                  colSpan={8}
                >
                  No sales invoices yet.
                </TableCell>
              </TableRow>
            ) : (
              rows.map((row) => {
                const ewbStatus = eWayBillStatuses[row.id]
                return (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">
                      <div className="flex items-center gap-2">
                        <span>{row.invoiceNumber}</span>
                        {ewbStatus ? (
                          <Badge variant={eWayBillStatusBadgeIntent(ewbStatus)}>
                            {ewbStatus === 'due' ? 'EWB due' : 'EWB'}
                          </Badge>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>{partyName(row.customerId)}</TableCell>
                    <TableCell>{row.invoiceDate}</TableCell>
                    <TableCell className="text-right">
                      {formatInr(row.taxableAmount)}
                    </TableCell>
                    <TableCell className="text-right">
                      {formatInr(row.totalGstAmount)}
                    </TableCell>
                    <TableCell className="text-right font-medium text-money-in">
                      {formatInr(row.totalAmount)}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={invoiceStatusBadgeIntent({
                          cancelled: row.status === 'cancelled',
                          paymentStatus: row.paymentStatus,
                        })}
                      >
                        {row.status === 'cancelled'
                          ? 'Cancelled'
                          : row.paymentStatus}
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <div className="flex items-center gap-1">
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button
                              onClick={() => openPreview(row)}
                              size="icon-sm"
                              type="button"
                              variant="ghost"
                            >
                              <EyeIcon />
                              <span className="sr-only">Preview invoice</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Preview</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button asChild size="icon-sm" variant="ghost">
                              <Link
                                params={{ invoiceId: row.id }}
                                to="/app/sales/$invoiceId/print"
                              >
                                <PrinterIcon />
                                <span className="sr-only">Print invoice</span>
                              </Link>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Print</TooltipContent>
                        </Tooltip>
                        {row.status === 'cancelled' ||
                        hasLaterSettlement(row) ? null : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button asChild size="icon-sm" variant="ghost">
                                <Link
                                  search={{ edit: row.id }}
                                  to="/app/sales/new"
                                >
                                  <PencilIcon />
                                  <span className="sr-only">Edit invoice</span>
                                </Link>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Edit</TooltipContent>
                          </Tooltip>
                        )}
                        {row.status === 'cancelled' ? null : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                onClick={() =>
                                  setEWayBillTarget({
                                    kind: 'invoice',
                                    id: row.id,
                                    number: row.invoiceNumber,
                                  })
                                }
                                size="icon-sm"
                                type="button"
                                variant="ghost"
                              >
                                <TruckIcon />
                                <span className="sr-only">E-way bill</span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>E-way bill</TooltipContent>
                          </Tooltip>
                        )}
                        {row.status === 'cancelled' ? null : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                onClick={() =>
                                  setRepeatTarget({
                                    id: row.id,
                                    invoiceNumber: row.invoiceNumber,
                                    invoiceDate: row.invoiceDate,
                                  })
                                }
                                size="icon-sm"
                                type="button"
                                variant="ghost"
                              >
                                <Repeat2Icon />
                                <span className="sr-only">Repeat invoice</span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Repeat</TooltipContent>
                          </Tooltip>
                        )}
                        {row.status === 'cancelled' ? null : (
                          <Tooltip>
                            <TooltipTrigger asChild>
                              <Button
                                className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                disabled={cancelInvoiceMutation.isPending}
                                onClick={() =>
                                  setCancelTarget({
                                    id: row.id,
                                    invoiceNumber: row.invoiceNumber,
                                  })
                                }
                                size="icon-sm"
                                variant="ghost"
                              >
                                <BanIcon />
                                <span className="sr-only">Cancel invoice</span>
                              </Button>
                            </TooltipTrigger>
                            <TooltipContent>Cancel</TooltipContent>
                          </Tooltip>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                )
              })
            )}
          </TableBody>
        </Table>
        {salesQuery.hasNextPage ? (
          <div className="flex justify-center">
            <Button
              disabled={salesQuery.isFetchingNextPage}
              onClick={() => void salesQuery.fetchNextPage()}
              type="button"
              variant="outline"
            >
              {salesQuery.isFetchingNextPage ? 'Loading…' : 'Load more'}
            </Button>
          </div>
        ) : null}
      </div>

      <VoucherPreviewSheet
        onOpenChange={setPreviewOpen}
        open={previewOpen}
        target={previewTarget}
      />

      <EWayBillDialog
        onOpenChange={(open) => {
          if (!open) setEWayBillTarget(null)
        }}
        target={eWayBillTarget}
      />

      <RepeatInvoiceDialog
        onOpenChange={(open) => {
          if (!open) setRepeatTarget(null)
        }}
        target={repeatTarget}
      />

      <AlertDialog
        onOpenChange={(open) => {
          if (!open) setCancelTarget(null)
        }}
        open={cancelTarget !== null}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Cancel invoice {cancelTarget?.invoiceNumber}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Stock, account balances and any payment taken with the bill will be
              reversed. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep invoice</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (cancelTarget) {
                  cancelInvoiceMutation.mutate({
                    companyId: companyId ?? '',
                    id: cancelTarget.id,
                  })
                }
                setCancelTarget(null)
              }}
            >
              Cancel invoice
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </WorkspacePage>
  )
}
