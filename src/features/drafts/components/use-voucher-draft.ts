import * as React from 'react'
import {
  skipToken,
  useMutation,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import { toast } from 'sonner'

import { toastActionError } from '#/features/app-shell/form-error.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'

import type {
  VoucherDraftForm,
  VoucherDraftKind,
} from '#/features/drafts/voucher-draft-service.ts'

/** Each form value with the setter that puts it back. */
export type DraftFields = Record<string, [unknown, (value: never) => void]>

/** Saves the voucher form as a draft and fills it from one. */
export function useVoucherDraft({
  kind,
  draftId,
  fields,
}: {
  kind: VoucherDraftKind
  /** The draft to reopen, from the address. */
  draftId?: string
  fields: DraftFields
}) {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { companyId, isReady } = useWorkspace()
  const [currentId, setCurrentId] = React.useState(draftId)
  const [filled, setFilled] = React.useState(false)
  const saveSale = useMutation(trpc.drafts.saveSale.mutationOptions())
  const savePurchase = useMutation(trpc.drafts.savePurchase.mutationOptions())
  const mutation = kind === 'sales' ? saveSale : savePurchase

  const query = useQuery({
    ...trpc.drafts.get.queryOptions(
      companyId && isReady && draftId
        ? { companyId, id: draftId }
        : skipToken,
    ),
    staleTime: 0,
    gcTime: 0,
    retry: false,
  })

  React.useEffect(() => {
    if (filled || !query.data) return
    const form = query.data.form as Record<string, unknown>
    for (const [key, [, set]] of Object.entries(fields)) {
      if (key in form) set(form[key] as never)
    }
    setFilled(true)
  }, [query.data, filled])

  React.useEffect(() => {
    if (query.isError) {
      setCurrentId(undefined)
      toast.error('That draft was not found.')
    }
  }, [query.isError])

  return {
    /** Pass to the posting so the draft goes with it. */
    draftId: currentId,
    loading: Boolean(draftId) && !filled && !query.isError,
    saving: mutation.isPending,
    forget(id: string) {
      if (id === currentId) setCurrentId(undefined)
    },
    refresh: () =>
      queryClient.invalidateQueries({ queryKey: trpc.drafts.pathKey() }),
    async save(partyName: string, totalAmount: string) {
      if (!companyId) return false
      try {
        const saved = await mutation.mutateAsync({
          companyId,
          id: currentId,
          partyName,
          totalAmount,
          form: Object.fromEntries(
            Object.entries(fields).map(([key, [value]]) => [key, value]),
          ) as VoucherDraftForm,
        })
        setCurrentId(saved.id)
        toast.success('Draft saved')
        await queryClient.invalidateQueries({ queryKey: trpc.drafts.pathKey() })
        return true
      } catch (error) {
        toastActionError(error, 'Could not save the draft')
        return false
      }
    },
  }
}
