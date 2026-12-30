import { skipToken, useQuery } from '@tanstack/react-query'

import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { defaultCompanySettings } from '#/features/settings/company-settings.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

import type { CompanySettings } from '#/features/settings/company-settings.ts'

/** The active company's switches; the defaults until they have loaded. */
export function useCompanySettings(): CompanySettings & { isReady: boolean } {
  const trpc = useTRPC()
  const { companyId, isReady } = useWorkspace()
  const query = useQuery({
    ...trpc.settings.get.queryOptions(
      companyId && isReady ? { companyId } : skipToken,
    ),
    staleTime: 5 * 60_000,
  })
  return {
    ...(query.data ?? defaultCompanySettings),
    isReady: query.data !== undefined || query.isError,
  }
}
