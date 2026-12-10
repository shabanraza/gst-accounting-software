import { readFileSync } from 'node:fs'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { getServerBaseUrl } from '#/lib/server-base-url.ts'

/** The `vars` block of wrangler.jsonc, which is what production runs with. */
function productionVars(): Record<string, string> {
  const jsonc = readFileSync('wrangler.jsonc', 'utf8')
  const json = jsonc
    .replace(/^\s*\/\/.*$/gm, '')
    .replace(/,(\s*[}\]])/g, '$1')
  return JSON.parse(json).vars
}

describe('production config', () => {
  afterEach(() => {
    vi.unstubAllEnvs()
  })

  test('gives invite links a base URL', () => {
    vi.stubEnv('DEV', false)
    vi.stubEnv('PROD', true)
    vi.stubEnv('BETTER_AUTH_URL', '')
    vi.stubEnv('SERVER_URL', '')
    for (const [name, value] of Object.entries(productionVars())) {
      vi.stubEnv(name, value)
    }

    expect(getServerBaseUrl()).toBe('https://hisaabkro.in')
  })
})
