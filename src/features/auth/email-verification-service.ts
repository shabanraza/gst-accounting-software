/**
 * Who has to confirm their email before using the app, and what to say when a
 * confirmation link or a Google sign-in fails. Server and client safe.
 */

type Env = Record<string, string | undefined>

/**
 * Only accounts created on or after `EMAIL_VERIFICATION_REQUIRED_FROM` are
 * held back, and only while email can actually be sent. Accounts that already
 * exist are never locked out.
 */
export function needsEmailVerification(
  user: { emailVerified?: boolean; createdAt?: Date | string },
  env: Env,
): boolean {
  if (user.emailVerified !== false || !user.createdAt) return false
  if (!env.RESEND_API_KEY) return false
  const from = Date.parse(env.EMAIL_VERIFICATION_REQUIRED_FROM ?? '')
  return new Date(user.createdAt).getTime() >= from
}

export function isGoogleConfigured(env: Env): boolean {
  return Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET)
}

export const EMAIL_UNVERIFIED_MESSAGE = 'Confirm your email to continue.'

const ERROR_MESSAGES: Record<string, string> = {
  TOKEN_EXPIRED: 'This confirmation link has expired.',
  INVALID_TOKEN: 'This confirmation link is not valid.',
  USER_NOT_FOUND: 'This confirmation link is not valid.',
  account_not_linked:
    'Sign in with your password and confirm your email, then you can use Google.',
  access_denied: 'Google sign-in was cancelled.',
}

export function authErrorMessage(code: string | undefined): string | null {
  if (!code) return null
  return ERROR_MESSAGES[code] ?? 'Sign-in did not finish. Try again.'
}
