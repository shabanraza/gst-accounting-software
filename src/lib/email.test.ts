import { afterEach, describe, expect, it, vi } from 'vitest'

import { buildVerificationEmail, sendVerificationEmail } from '#/lib/email.ts'

describe('buildVerificationEmail', () => {
  const url =
    'https://hisaabkro.in/api/auth/verify-email?token=abc&callbackURL=%2Fapp%2Fdashboard'

  it('uses a short, plain subject', () => {
    expect(buildVerificationEmail(url).subject).toBe(
      'Confirm your email for HisaabKro',
    )
  })

  it('has exactly one link, pointing at the verification url', () => {
    const { html } = buildVerificationEmail(url)
    expect(html.match(/<a /g) ?? []).toHaveLength(1)
    expect(html).toContain(`href="${url.replaceAll('&', '&amp;')}"`)
    expect(html).toContain('Confirm email')
  })

  it('escapes the url so it cannot break out of the attribute', () => {
    const { html } = buildVerificationEmail('https://x.test/?a="><script>')
    expect(html).not.toContain('"><script>')
  })
})

describe('sendVerificationEmail', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
    vi.unstubAllGlobals()
    vi.restoreAllMocks()
  })

  it('fails when Resend refuses, so a resend does not claim success', async () => {
    vi.stubEnv('RESEND_API_KEY', 'key')
    vi.stubGlobal('fetch', async () => new Response('no', { status: 403 }))
    vi.spyOn(console, 'error').mockImplementation(() => {})

    await expect(
      sendVerificationEmail({ to: 'a@example.test', url: 'https://x.test' }),
    ).rejects.toThrow()
  })
})
