import * as React from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useSearch } from '@tanstack/react-router'

import { Button } from '#/components/ui/button.tsx'
import { Input } from '#/components/ui/input.tsx'
import {
  AuthFieldGroup,
  AuthFooterText,
  AuthForm,
  AuthPage,
} from '#/features/auth/components/auth-form-layout.tsx'
import { authErrorMessage } from '#/features/auth/email-verification-service.ts'
import { useTRPC } from '#/integrations/trpc/react.ts'
import { authClient } from '#/lib/auth-client.ts'

/**
 * Where a new account waits for its confirmation, and where every
 * confirmation link lands, working or not.
 */
export function VerifyEmailPanel() {
  const { error: linkError } = useSearch({ from: '/verify-email' })
  const navigate = useNavigate()
  const trpc = useTRPC()
  const queryClient = useQueryClient()
  const { data: session, isPending, refetch } = authClient.useSession()
  const verification = useQuery({
    ...trpc.auth.verification.queryOptions(),
    staleTime: 0,
    refetchOnWindowFocus: 'always',
  })
  const [typedEmail, setTypedEmail] = React.useState('')
  const [notice, setNotice] = React.useState<string | null>(null)
  const [error, setError] = React.useState<string | null>(null)
  const [isSending, setIsSending] = React.useState(false)

  const user = session?.user
  const waiting = verification.data?.required === true
  const done =
    Boolean(user) &&
    (!linkError || user?.emailVerified === true) &&
    verification.data !== undefined &&
    !verification.isFetching &&
    !waiting

  React.useEffect(() => {
    if (done) void navigate({ to: '/app/dashboard', replace: true })
  }, [done, navigate])

  async function resend(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError(null)
    setNotice(null)
    setIsSending(true)
    const result = await authClient.sendVerificationEmail({
      email: user?.email ?? typedEmail,
      callbackURL: '/verify-email',
    })
    setIsSending(false)
    if (result.error) {
      setError(result.error.message ?? 'Unable to send the email.')
      return
    }
    setNotice('Confirmation email sent. Check your inbox and spam folder.')
  }

  async function checkAgain() {
    setError(null)
    // Rewrites the cookie copy of the session, which may predate the click.
    await authClient.getSession({ query: { disableCookieCache: true } })
    await refetch()
    const status = await verification.refetch()
    if (status.data?.required) {
      setError('Your email is not confirmed yet.')
    }
  }

  async function signOut() {
    await authClient.signOut()
    queryClient.clear()
    void navigate({ to: '/login' })
  }

  if (isPending || done) return null

  const problem = authErrorMessage(linkError)

  return (
    <AuthPage
      description={
        problem ??
        (user
          ? `We sent a confirmation link to ${user.email}.`
          : 'Enter your email to get a confirmation link.')
      }
      title={problem ? 'Link did not work' : 'Check your email'}
    >
      <AuthForm onSubmit={(event) => void resend(event)}>
        {user ? null : (
          <AuthFieldGroup htmlFor="verify-email" label="Email">
            <Input
              autoComplete="email"
              id="verify-email"
              onChange={(event) => setTypedEmail(event.target.value)}
              placeholder="you@business.com"
              required
              type="email"
              value={typedEmail}
            />
          </AuthFieldGroup>
        )}
        {error ? (
          <p className="text-xs text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {notice ? (
          <p className="text-xs text-muted-foreground" role="status">
            {notice}
          </p>
        ) : null}
        <Button className="w-full" disabled={isSending} type="submit">
          {isSending ? 'Sending...' : 'Resend email'}
        </Button>
        {waiting ? (
          <Button
            className="w-full"
            onClick={() => void checkAgain()}
            type="button"
            variant="outline"
          >
            I have confirmed
          </Button>
        ) : null}
        <AuthFooterText>
          {user ? (
            <Button onClick={() => void signOut()} type="button" variant="link">
              Sign out
            </Button>
          ) : (
            <Link
              className="font-medium text-foreground underline-offset-4 hover:underline"
              to="/login"
            >
              Back to sign in
            </Link>
          )}
        </AuthFooterText>
      </AuthForm>
    </AuthPage>
  )
}
