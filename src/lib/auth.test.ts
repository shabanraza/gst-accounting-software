import { beforeEach, describe, expect, it, vi } from 'vitest'

import type { BetterAuthOptions } from 'better-auth'

const sendVerificationEmail = vi.fn(
  async (_input: { to: string; url: string }) => {},
)

// No database: Better Auth falls back to its in-memory adapter.
vi.mock('#/db/client.ts', () => ({ getDb: () => null }))
vi.mock('#/lib/email.ts', () => ({
  sendVerificationEmail: (input: { to: string; url: string }) =>
    sendVerificationEmail(input),
  sendPasswordResetEmail: async () => {},
}))

vi.stubEnv('BETTER_AUTH_URL', 'http://localhost:3000')
vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-that-is-long-enough-1234567890')

const { auth, withAppCallback } = await import('#/lib/auth.ts')

const password = 'a-long-test-password'

describe('withAppCallback', () => {
  it('points the default callback at the confirmation page', () => {
    expect(
      withAppCallback(
        'https://hisaabkro.in/api/auth/verify-email?token=t&callbackURL=%2F',
      ),
    ).toBe(
      'https://hisaabkro.in/api/auth/verify-email?token=t&callbackURL=%2Fverify-email',
    )
  })

  it('handles a relative link', () => {
    expect(withAppCallback('/api/auth/verify-email?token=t')).toBe(
      '/api/auth/verify-email?token=t&callbackURL=%2Fverify-email',
    )
  })

  it('leaves a client-chosen callback alone', () => {
    const url = '/api/auth/verify-email?token=t&callbackURL=%2Fonboarding'
    expect(withAppCallback(url)).toBe(url)
  })
})

describe('auth email verification', () => {
  beforeEach(() => sendVerificationEmail.mockClear())

  it('does not require verification to sign in', () => {
    const options: BetterAuthOptions = auth.options
    expect(options.emailAndPassword?.requireEmailVerification).not.toBe(true)
  })

  it('sends a verification email on sign-up and still signs the user in', async () => {
    const result = await auth.api.signUpEmail({
      body: { name: 'New User', email: 'new-user@example.test', password },
    })

    expect(result.token).toBeTruthy()
    expect(result.user.emailVerified).toBe(false)
    expect(sendVerificationEmail).toHaveBeenCalledTimes(1)
    const [{ to, url }] = sendVerificationEmail.mock.calls[0]
    expect(to).toBe('new-user@example.test')
    expect(new URL(url).searchParams.get('callbackURL')).toBe('/verify-email')
  })

  it('lets an unverified user sign in with their password', async () => {
    await auth.api.signUpEmail({
      body: {
        name: 'Second User',
        email: 'second-user@example.test',
        password,
      },
    })

    const result = await auth.api.signInEmail({
      body: { email: 'second-user@example.test', password },
    })

    expect(result.token).toBeTruthy()
    expect(result.user.emailVerified).toBe(false)
  })

  it('still creates and signs in the account when the email fails to send', async () => {
    sendVerificationEmail.mockRejectedValueOnce(new Error('Resend is down'))

    const result = await auth.api.signUpEmail({
      body: {
        name: 'Fourth User',
        email: 'fourth-user@example.test',
        password,
      },
    })

    expect(result.token).toBeTruthy()
  })

  it('keeps a callback the client asked for', async () => {
    await auth.api.signUpEmail({
      body: {
        name: 'Third User',
        email: 'third-user@example.test',
        password,
        callbackURL: '/onboarding',
      },
    })

    const [{ url }] = sendVerificationEmail.mock.calls[0]
    expect(new URL(url).searchParams.get('callbackURL')).toBe('/onboarding')
  })
})
