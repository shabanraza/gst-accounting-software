import { createFileRoute } from '@tanstack/react-router'
import { z } from 'zod'

import { VerifyEmailPanel } from '#/features/auth/components/verify-email-panel.tsx'
import { noindexHead } from '#/lib/seo.ts'

export const Route = createFileRoute('/verify-email')({
  head: noindexHead,
  validateSearch: z.object({ error: z.string().optional() }),
  component: VerifyEmailRoute,
})

function VerifyEmailRoute() {
  return <VerifyEmailPanel />
}
