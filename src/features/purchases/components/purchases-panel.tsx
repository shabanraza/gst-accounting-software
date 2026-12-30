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
  PencilIcon,
  PlusIcon,
  PrinterIcon,
  TruckIcon,
} from 'lucide-react'
import { toast } from 'sonner'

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
import {
  invoiceStatusBadgeIntent,
  reverseChargeBadgeIntent,
} from '#/lib/badge-intent.ts'
import { Button } from '#/components/ui/button.tsx'
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from '#/components/ui/card.tsx'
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
import { formatInr } from '#/lib/format-inr.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

export function PurchasesPanel({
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
    supplierBillNumber: string
  } | null>(null)

  const partiesQuery = useQuery(
    trpc.parties.list.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
  )
  const partyFilter = resolveListFilter(
    partyId,
    (partiesQuery.data ?? []).map((party) => ({
      id: party.id,
      label: party.name,
    })),
    partiesQuery.isSuccess,
  )

  const purchasesQuery = useInfiniteQuery(
    trpc.purchases.list.infiniteQueryOptions(
      companyId && isReady
        ? {
            companyId,
            limit: VOUCHER_LIST_PAGE_SIZE,
            partyId: partyFilter.id,
            paymentStatus: filter === 'all' ? undefined : filter,
            includeCancelled: filter === 'all',
            search: query.trim() || undefined,
          }
        : skipToken,
      {
        getNextPageParam: (lastPage) =>
          nextVoucherListCursor(
            lastPage,
            VOUCHER_LIST_PAGE_SIZE,
            (row) => row.billDate,
          ),
      },
    ),
  )
  const cancelBill = useMutation({
    ...trpc.purchases.cancelBill.mutationOptions(),
    onSuccess: (bill) => {
      void queryClient.invalidateQueries({
        queryKey: trpc.purchases.pathKey(),
      })
      void queryClient.invalidateQueries({
        queryKey: trpc.inventory.pathKey(),
      })
      toast.success(`Purchase bill ${bill.supplierBillNumber} cancelled.`)
    },
    onError: (error) => {
      toastActionError(error, 'Failed to cancel bill')
    },
  })
  const partyName = React.useMemo(() => {
    const map = new Map(
      (partiesQuery.data ?? []).map((party) => [party.id, party.name]),
    )
    return (id: string) => map.get(id) ?? id.slice(0, 8)
  }, [partiesQuery.data])

  const rows = purchasesQuery.data?.pages.flat() ?? []

  function openPreview(row: { id: string; supplierBillNumber: string }) {
    setPreviewTarget({
      kind: 'purchase',
      id: row.id,
      number: row.supplierBillNumber,
    })
    setPreviewOpen(true)
  }

  return (
    <WorkspacePage
      actions={
        <Button asChild>
          <Link to="/app/purchases/new">
            <PlusIcon data-icon="inline-start" />
            New purchase bill
          </Link>
        </Button>
      }
      description="Purchase register from posted supplier bills."
      title="Purchases"
    >
      <Card>
        <CardHeader className="gap-3">
          <div className="flex flex-col gap-1">
            <CardTitle className="flex items-center gap-2 text-base">
              <TruckIcon className="size-4 text-muted-foreground" />
              Purchase bills
            </CardTitle>
            <CardDescription>{rows.length} loaded vouchers</CardDescription>
          </div>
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
              onChange={(event) => setQuery(event.target.value)}
              placeholder="Search bill or supplier"
              value={query}
              wrapperClassName="w-full max-w-sm"
            />
          </div>
        </CardHeader>
        <CardContent className="flex flex-col gap-4 px-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>Supplier bill</TableHead>
                <TableHead>Supplier</TableHead>
                <TableHead>Date</TableHead>
                <TableHead>Due</TableHead>
                <TableHead className="text-right">Taxable</TableHead>
                <TableHead className="text-right">Tax</TableHead>
                <TableHead className="text-right">Total</TableHead>
                <TableHead>Status</TableHead>
                <TableHead />
              </TableRow>
            </TableHeader>
            <TableBody>
              {purchasesQuery.isLoading ? (
                <TableRow>
                  <TableCell
                    className="py-10 text-center text-muted-foreground"
                    colSpan={9}
                  >
                    Loading purchases…
                  </TableCell>
                </TableRow>
              ) : rows.length === 0 ? (
                <TableRow>
                  <TableCell
                    className="py-10 text-center text-muted-foreground"
                    colSpan={9}
                  >
                    No purchase bills yet.
                  </TableCell>
                </TableRow>
              ) : (
                rows.map((row) => (
                  <TableRow key={row.id}>
                    <TableCell className="font-medium">
                      {row.supplierBillNumber}
                    </TableCell>
                    <TableCell>{partyName(row.supplierId)}</TableCell>
                    <TableCell>{row.billDate}</TableCell>
                    <TableCell>{row.dueDate}</TableCell>
                    <TableCell className="text-right">{formatInr(row.taxableAmount)}</TableCell>
                    <TableCell className="text-right">
                      <span className="inline-flex items-center justify-end gap-1.5">
                        {row.reverseCharge ? (
                          <Badge variant={reverseChargeBadgeIntent()}>RCM</Badge>
                        ) : null}
                        {formatInr(row.totalGstAmount)}
                      </span>
                    </TableCell>
                    <TableCell className="text-right font-medium text-money-out">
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
                              <span className="sr-only">Preview bill</span>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Preview</TooltipContent>
                        </Tooltip>
                        <Tooltip>
                          <TooltipTrigger asChild>
                            <Button asChild size="icon-sm" variant="ghost">
                              <Link
                                params={{ billId: row.id }}
                                to="/app/purchases/$billId/print"
                              >
                                <PrinterIcon />
                                <span className="sr-only">Print bill</span>
                              </Link>
                            </Button>
                          </TooltipTrigger>
                          <TooltipContent>Print</TooltipContent>
                        </Tooltip>
                        {row.status === 'cancelled' ||
                        row.outstandingAmount !== row.totalAmount ? null : (
                          <>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button asChild size="icon-sm" variant="ghost">
                                  <Link
                                    search={{ edit: row.id }}
                                    to="/app/purchases/new"
                                  >
                                    <PencilIcon />
                                    <span className="sr-only">Edit bill</span>
                                  </Link>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Edit</TooltipContent>
                            </Tooltip>
                            <Tooltip>
                              <TooltipTrigger asChild>
                                <Button
                                  className="text-destructive hover:bg-destructive/10 hover:text-destructive"
                                  disabled={cancelBill.isPending}
                                  onClick={() =>
                                    setCancelTarget({
                                      id: row.id,
                                      supplierBillNumber:
                                        row.supplierBillNumber,
                                    })
                                  }
                                  size="icon-sm"
                                  type="button"
                                  variant="ghost"
                                >
                                  <BanIcon />
                                  <span className="sr-only">Cancel bill</span>
                                </Button>
                              </TooltipTrigger>
                              <TooltipContent>Cancel</TooltipContent>
                            </Tooltip>
                          </>
                        )}
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
          {purchasesQuery.hasNextPage ? (
            <div className="flex justify-center px-4">
              <Button
                disabled={purchasesQuery.isFetchingNextPage}
                onClick={() => void purchasesQuery.fetchNextPage()}
                type="button"
                variant="outline"
              >
                {purchasesQuery.isFetchingNextPage ? 'Loading…' : 'Load more'}
              </Button>
            </div>
          ) : null}
        </CardContent>
      </Card>

      <VoucherPreviewSheet
        onOpenChange={setPreviewOpen}
        open={previewOpen}
        target={previewTarget}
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
              Cancel bill {cancelTarget?.supplierBillNumber}?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Stock and account balances will be reversed. This can't be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep bill</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                if (cancelTarget && companyId) {
                  cancelBill.mutate({ companyId, id: cancelTarget.id })
                }
                setCancelTarget(null)
              }}
            >
              Cancel bill
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </WorkspacePage>
  )
}
