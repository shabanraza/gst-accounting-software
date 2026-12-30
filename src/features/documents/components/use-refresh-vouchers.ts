import * as React from 'react'
import { useQueryClient } from '@tanstack/react-query'

import { useTRPC } from '#/integrations/trpc/react.ts'

/** Reloads everything a sale, purchase, payment or return changes. */
export function useRefreshVouchers() {
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  return React.useCallback(
    () =>
      Promise.all(
        [
          trpc.sales.pathKey(),
          trpc.purchases.pathKey(),
          trpc.returns.pathKey(),
          trpc.payments.pathKey(),
          trpc.voucherHistory.pathKey(),
          trpc.inventory.pathKey(),
          trpc.dashboard.pathKey(),
        ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
      ),
    [queryClient, trpc],
  )
}
