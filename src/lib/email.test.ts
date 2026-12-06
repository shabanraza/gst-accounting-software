import { describe, expect, it } from 'vitest'

import { buildVerificationEmail } from '#/lib/email.ts'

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
