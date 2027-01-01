import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'

import { trpcClient } from '#/integrations/tanstack-query/root-provider.tsx'

/**
 * For signed-in pages outside `/app`. An effect, because route checks do not
 * run again in the browser for a page opened directly. The server refuses the
 * calls either way.
 */
export function useRedirectIfUnverified() {
  const navigate = useNavigate()
  React.useEffect(() => {
    trpcClient.auth.verification.query().then(
      ({ required }) => {
        if (required) void navigate({ to: '/verify-email', replace: true })
      },
      () => undefined,
    )
  }, [navigate])
}
