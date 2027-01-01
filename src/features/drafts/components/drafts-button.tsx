import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { Link } from '@tanstack/react-router'
import { Trash2Icon } from 'lucide-react'

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '#/components/ui/alert-dialog.tsx'
import { Badge } from '#/components/ui/badge.tsx'
import { Button } from '#/components/ui/button.tsx'
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from '#/components/ui/sheet.tsx'
import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { formatMediumDate, localCalendarDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

import type { VoucherDraftKind } from '#/features/drafts/voucher-draft-service.ts'

/** The saved drafts of one kind; hidden while there are none. */
export function DraftsButton({
  kind,
  onDeleted,
}: {
  kind: VoucherDraftKind
  onDeleted?: (id: string) => void
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, capabilities, isReady } = useWorkspace()
  const [open, setOpen] = React.useState(false)
  const isSales = kind === 'sales'
  const canEdit = capabilities.includes(
    isSales ? 'post_sales' : 'post_purchase',
  )
  const drafts = useQuery({
    ...trpc.drafts.list.queryOptions(
      companyId && isReady ? { companyId, kind } : skipToken,
    ),
    staleTime: 0,
  })
  const deleteSale = useMutation(trpc.drafts.deleteSale.mutationOptions())
  const deletePurchase = useMutation(
    trpc.drafts.deletePurchase.mutationOptions(),
  )

  async function remove(id: string) {
    if (!companyId) return
    try {
      await (isSales ? deleteSale : deletePurchase).mutateAsync({
        companyId,
        id,
      })
      onDeleted?.(id)
      await queryClient.invalidateQueries({ queryKey: trpc.drafts.pathKey() })
    } catch (error) {
      toastActionError(error, 'Could not delete the draft')
    }
  }

  const rows = drafts.data ?? []
  if (!canEdit || rows.length === 0) return null

  return (
    <Sheet onOpenChange={setOpen} open={open}>
      <SheetTrigger asChild>
        <Button size="lg" type="button" variant="outline">
          Drafts
          <Badge variant="neutral">{rows.length}</Badge>
        </Button>
      </SheetTrigger>
      <SheetContent className="overflow-y-auto">
        <SheetHeader>
          <SheetTitle>{isSales ? 'Sale drafts' : 'Purchase drafts'}</SheetTitle>
        </SheetHeader>
        <ul className="flex flex-col divide-y px-4 pb-4">
          {rows.map((draft) => (
            <li className="flex items-center gap-2 py-2" key={draft.id}>
              <Link
                className="flex min-w-0 flex-1 flex-col rounded-md py-1 outline-none focus-visible:ring-2 focus-visible:ring-ring"
                onClick={() => setOpen(false)}
                search={{ draft: draft.id }}
                to={isSales ? '/app/sales/new' : '/app/purchases/new'}
              >
                <span className="truncate font-medium">
                  {draft.partyName || (isSales ? 'No customer' : 'No supplier')}
                </span>
                <span className="text-xs text-muted-foreground">
                  {formatMediumDate(
                    localCalendarDate(new Date(draft.updatedAt)),
                  )}
                </span>
              </Link>
              <span className="tabular-nums">
                {formatInr(draft.totalAmount)}
              </span>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button
                    aria-label="Delete draft"
                    size="icon"
                    type="button"
                    variant="ghost"
                  >
                    <Trash2Icon />
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Keep</AlertDialogCancel>
                    <AlertDialogAction
                      onClick={() => void remove(draft.id)}
                      variant="destructive"
                    >
                      Delete
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </li>
          ))}
        </ul>
      </SheetContent>
    </Sheet>
  )
}
