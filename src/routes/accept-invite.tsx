import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { AcceptInvitePanel } from '#/features/team/components/accept-invite-panel.tsx'
import { useRedirectIfUnverified } from '#/features/auth/use-redirect-if-unverified.ts'
import { authClient } from '#/lib/auth-client.ts'
import { noindexHead } from '#/lib/seo.ts'

const searchSchema = z.object({
  token: z.string().optional(),
})

export const Route = createFileRoute('/accept-invite')({
  head: noindexHead,
  validateSearch: searchSchema,
  beforeLoad: async () => {
    if (typeof window === 'undefined') return
    const session = await authClient.getSession()
    if (!session.data) {
      throw redirect({ to: '/login' })
    }
  },
  component: AcceptInviteRoute,
})

function AcceptInviteRoute() {
  useRedirectIfUnverified()
  return <AcceptInvitePanel />
}
