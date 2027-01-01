/** Google sign-in through Better Auth, with Google's token endpoint faked. */
import { afterAll, describe, expect, it, vi } from 'vitest'

vi.mock('#/db/client.ts', () => ({ getDb: () => null }))
const resetLinks: Array<string> = []
vi.mock('#/lib/email.ts', () => ({
  sendVerificationEmail: async () => {},
  sendPasswordResetEmail: async ({ url }: { url: string }) => {
    resetLinks.push(url)
  },
}))

const origin = 'http://localhost:3000'
vi.stubEnv('BETTER_AUTH_URL', origin)
vi.stubEnv('BETTER_AUTH_SECRET', 'test-secret-that-is-long-enough-1234567890')
vi.stubEnv('GOOGLE_CLIENT_ID', 'test-client')
vi.stubEnv('GOOGLE_CLIENT_SECRET', 'test-secret')

const { auth } = await import('#/lib/auth.ts')

let profile = { sub: '', email: '', email_verified: true, name: 'G User' }
const encode = (value: object) =>
  Buffer.from(JSON.stringify(value)).toString('base64url')

vi.stubGlobal('fetch', async () =>
  Response.json({
    access_token: 'access',
    token_type: 'Bearer',
    id_token: `${encode({ alg: 'none' })}.${encode(profile)}.x`,
  }),
)
afterAll(() => vi.unstubAllGlobals())

async function signInWithGoogle(next: typeof profile) {
  profile = next
  const start = await auth.handler(
    new Request(`${origin}/api/auth/sign-in/social`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin },
      body: JSON.stringify({
        provider: 'google',
        callbackURL: '/app/dashboard',
        errorCallbackURL: '/login',
      }),
    }),
  )
  const consent = new URL((await start.json()).url)
  const done = await auth.handler(
    new Request(
      `${origin}/api/auth/callback/google?code=c&state=${consent.searchParams.get('state')}`,
      {
        headers: {
          cookie: start.headers
            .getSetCookie()
            .map((c) => c.split(';')[0])
            .join('; '),
        },
      },
    ),
  )
  return { consent, location: done.headers.get('location') ?? '' }
}

async function passwordUser(email: string, verified: boolean) {
  await auth.api.signUpEmail({
    body: { name: 'P', email, password: 'a-long-test-password' },
  })
  const context = await auth.$context
  if (verified) {
    await context.internalAdapter.updateUserByEmail(email, {
      emailVerified: true,
    })
  }
}

async function providersOf(email: string) {
  const context = await auth.$context
  const found = await context.internalAdapter.findUserByEmail(email, {
    includeAccounts: true,
  })
  return found?.accounts.map((a) => a.providerId).sort()
}

describe('Google sign-in', () => {
  it('uses the callback path registered with Google', async () => {
    const { consent, location } = await signInWithGoogle({
      sub: 'g1',
      email: 'fresh@example.test',
      email_verified: true,
      name: 'Fresh',
    })
    expect(consent.searchParams.get('redirect_uri')).toBe(
      `${origin}/api/auth/callback/google`,
    )
    expect(location).toBe('/app/dashboard')
  })

  it('links to a password account whose email is verified', async () => {
    await passwordUser('verified@example.test', true)
    await signInWithGoogle({
      sub: 'g2',
      email: 'verified@example.test',
      email_verified: true,
      name: 'V',
    })
    expect(await providersOf('verified@example.test')).toEqual([
      'credential',
      'google',
    ])
  })

  it('does not link to an account nobody has proved they own', async () => {
    await passwordUser('unverified@example.test', false)
    const { location } = await signInWithGoogle({
      sub: 'g3',
      email: 'unverified@example.test',
      email_verified: true,
      name: 'U',
    })
    expect(location).toContain('/login?error=account_not_linked')
    expect(await providersOf('unverified@example.test')).toEqual(['credential'])
  })

  it('does not link when Google has not verified the email', async () => {
    await passwordUser('other@example.test', true)
    await signInWithGoogle({
      sub: 'g4',
      email: 'other@example.test',
      email_verified: false,
      name: 'O',
    })
    expect(await providersOf('other@example.test')).toEqual(['credential'])
  })
})

describe('someone else signed up with your address', () => {
  it('a password reset shuts them out and lets Google in', async () => {
    const email = 'owner@example.com'
    await passwordUser(email, false)
    const signIn = (password: string) =>
      auth.api.signInEmail({ body: { email, password } })
    const theirs = await signIn('a-long-test-password')

    await auth.api.requestPasswordReset({
      body: { email, redirectTo: '/reset-password' },
    })
    const token = new URL(resetLinks.at(-1)!, origin).pathname.split('/').pop()!
    await auth.api.resetPassword({
      body: { token, newPassword: 'the-owners-new-password' },
    })

    await expect(signIn('a-long-test-password')).rejects.toThrow()
    const context = await auth.$context
    expect(await context.internalAdapter.findSession(theirs.token)).toBeNull()
    const google = await signInWithGoogle({
      sub: 'owner',
      email,
      email_verified: true,
      name: 'Owner',
    })
    expect(google.location).toBe('/app/dashboard')
  })
})
