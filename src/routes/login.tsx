import { createFileRoute, redirect } from '@tanstack/react-router'
import { z } from 'zod'

import { LoginForm } from '#/features/auth/components/login-form.tsx'
import { authClient } from '#/lib/auth-client.ts'
import { noindexHead } from '#/lib/seo.ts'

export const Route = createFileRoute('/login')({
  head: noindexHead,
  validateSearch: z.object({ error: z.string().optional() }),
  beforeLoad: async () => {
    if (typeof window === 'undefined') return
    const session = await authClient.getSession()
    if (session.data) {
      throw redirect({ to: '/app/dashboard' })
    }
  },
  component: LoginRoute,
})

function LoginRoute() {
  return <LoginForm />
}
