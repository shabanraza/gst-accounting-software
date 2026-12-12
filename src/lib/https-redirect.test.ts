import { describe, expect, test } from 'vitest'

import { httpsRedirect } from '#/lib/https-redirect.ts'

describe('httpsRedirect', () => {
  test('sends a plain-http page load to https with the same path and query', () => {
    const response = httpsRedirect(
      new Request('http://hisaabkro.in/app/sales/new?from=dashboard'),
    )

    expect(response?.status).toBe(301)
    expect(response?.headers.get('location')).toBe(
      'https://hisaabkro.in/app/sales/new?from=dashboard',
    )
  })

  test('keeps the method for a plain-http POST', () => {
    const response = httpsRedirect(
      new Request('http://www.hisaabkro.in/api/trpc/team.invite', {
        method: 'POST',
      }),
    )

    expect(response?.status).toBe(308)
    expect(response?.headers.get('location')).toBe(
      'https://www.hisaabkro.in/api/trpc/team.invite',
    )
  })

  test('leaves https requests alone', () => {
    expect(httpsRedirect(new Request('https://hisaabkro.in/app'))).toBeNull()
  })

  test('leaves local dev alone', () => {
    expect(httpsRedirect(new Request('http://localhost:3000/app'))).toBeNull()
    expect(httpsRedirect(new Request('http://127.0.0.1:3000/app'))).toBeNull()
  })
})
