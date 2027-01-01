import { useQuery } from '@tanstack/react-query'

import { env } from '#/env.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'

/**
 * The Google button shows when the server has both Google secrets. An explicit
 * `VITE_ENABLE_GOOGLE_AUTH=false` at build time hides it regardless.
 */
export function isGoogleAuthEnabled(flag: string | undefined): boolean {
  return flag !== 'false'
}

export function useShowGoogle(): boolean {
  const trpc = useTRPC()
  const enabled = isGoogleAuthEnabled(env.VITE_ENABLE_GOOGLE_AUTH)
  const providers = useQuery({
    ...trpc.auth.providers.queryOptions(),
    enabled,
  })
  return enabled && providers.data?.google === true
}
