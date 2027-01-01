import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { expo } from '@better-auth/expo'
import { bearer } from 'better-auth/plugins'
import { tanstackStartCookies } from 'better-auth/tanstack-start'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'
import {
  getMobileTrustedOrigins,
  mergeTrustedOrigins,
} from '#/lib/auth-mobile-config.ts'
import { sendPasswordResetEmail, sendVerificationEmail } from '#/lib/email.ts'

const database = getDb()

const googleClientId = process.env.GOOGLE_CLIENT_ID
const googleClientSecret = process.env.GOOGLE_CLIENT_SECRET

const configuredTrustedOrigins = process.env.BETTER_AUTH_TRUSTED_ORIGINS?.split(
  ',',
)
  .map((origin) => origin.trim())
  .filter(Boolean)

/**
 * Better Auth points the verification link back to `/` unless the client sent
 * a `callbackURL`. Send those people to the confirmation page, which opens
 * the app or explains why the link did not work.
 */
export function withAppCallback(verificationUrl: string) {
  const placeholderOrigin = 'http://placeholder.invalid'
  try {
    const url = new URL(verificationUrl, placeholderOrigin)
    const callback = url.searchParams.get('callbackURL')
    if (callback && callback !== '/') return verificationUrl
    url.searchParams.set('callbackURL', '/verify-email')
    return url.origin === placeholderOrigin
      ? `${url.pathname}${url.search}`
      : url.toString()
  } catch {
    return verificationUrl
  }
}

export const auth = betterAuth({
  baseURL: process.env.BETTER_AUTH_URL,
  secret: process.env.BETTER_AUTH_SECRET,
  trustedOrigins: mergeTrustedOrigins(
    configuredTrustedOrigins ?? [],
    getMobileTrustedOrigins(),
  ),
  ...(database
    ? {
        database: drizzleAdapter(database, {
          provider: 'pg',
          schema: {
            user: schema.user,
            session: schema.session,
            account: schema.account,
            verification: schema.verification,
          },
        }),
      }
    : {}),
  session: {
    // Every API call reads the session; a signed cookie copy saves that
    // database round trip. A revoked session stays valid for at most 5 minutes.
    cookieCache: { enabled: true, maxAge: 5 * 60 },
  },
  emailAndPassword: {
    enabled: true,
    sendResetPassword: async ({ user, url }) => {
      await sendPasswordResetEmail({ to: user.email, url })
    },
    // Someone else may have signed up with this address first. A reset proves
    // who reads the mailbox: confirm the email and sign everyone else out.
    revokeSessionsOnPasswordReset: true,
    onPasswordReset: async ({ user }): Promise<void> => {
      const context = await auth.$context
      await context.internalAdapter.updateUser(user.id, { emailVerified: true })
    },
  },
  // `requireEmailVerification` stays off: it would lock out every existing
  // unverified account. New accounts are held back by the tRPC procedures, see
  // `needsEmailVerification`.
  //
  // Account linking keeps Better Auth's defaults: Google joins an existing
  // account only when both Google and this app have verified the email, so
  // a stranger's unconfirmed account is never joined. A password reset takes
  // such an account back.
  emailVerification: {
    sendOnSignUp: true,
    autoSignInAfterVerification: true,
    sendVerificationEmail: async ({ user, url }, request): Promise<void> => {
      try {
        await sendVerificationEmail({
          to: user.email,
          url: withAppCallback(url),
        })
      } catch (error) {
        // Only a signed-in caller hears of the failure: an error for some
        // addresses and not others would say which ones have accounts.
        const session =
          request && (await auth.api.getSession({ headers: request.headers }))
        if (session) throw error
        console.error(error)
      }
    },
  },
  socialProviders:
    googleClientId && googleClientSecret
      ? {
          google: {
            clientId: googleClientId,
            clientSecret: googleClientSecret,
          },
        }
      : {},
  plugins: [expo(), bearer(), tanstackStartCookies()],
})
