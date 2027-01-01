import { describe, expect, test } from 'vitest'

import {
  authErrorMessage,
  needsEmailVerification,
} from '#/features/auth/email-verification-service.ts'

const env = {
  RESEND_API_KEY: 'key',
  EMAIL_VERIFICATION_REQUIRED_FROM: '2027-02-01T00:00:00Z',
}
const newUser = { emailVerified: false, createdAt: new Date('2027-02-02') }

describe('needsEmailVerification', () => {
  test('applies to an unverified account created after the start date', () => {
    expect(needsEmailVerification(newUser, env)).toBe(true)
  })

  test('never locks out an account that existed before the start date', () => {
    expect(
      needsEmailVerification(
        { emailVerified: false, createdAt: new Date('2027-01-31') },
        env,
      ),
    ).toBe(false)
  })

  test('lets a verified account through', () => {
    expect(
      needsEmailVerification({ ...newUser, emailVerified: true }, env),
    ).toBe(false)
  })

  test('is off when email sending is not configured', () => {
    expect(
      needsEmailVerification(newUser, { ...env, RESEND_API_KEY: '' }),
    ).toBe(false)
  })

  test.each([undefined, '', 'soon'])(
    'is off when the start date is %j',
    (value) => {
      expect(
        needsEmailVerification(newUser, {
          ...env,
          EMAIL_VERIFICATION_REQUIRED_FROM: value,
        }),
      ).toBe(false)
    },
  )

  test('reads a createdAt that arrives as a string', () => {
    expect(
      needsEmailVerification(
        { emailVerified: false, createdAt: '2027-02-02T00:00:00Z' },
        env,
      ),
    ).toBe(true)
  })
})

describe('authErrorMessage', () => {
  test('explains an expired link', () => {
    expect(authErrorMessage('TOKEN_EXPIRED')).toMatch(/expired/i)
  })

  test('tells an unlinked account how to get in', () => {
    expect(authErrorMessage('account_not_linked')).toMatch(/password/i)
  })

  test('has a fallback and stays quiet without a code', () => {
    expect(authErrorMessage('something_else')).toMatch(/try again/i)
    expect(authErrorMessage(undefined)).toBeNull()
  })
})
