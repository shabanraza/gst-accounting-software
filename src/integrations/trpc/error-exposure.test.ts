import { fetchRequestHandler } from '@trpc/server/adapters/fetch'
import { DrizzleQueryError } from 'drizzle-orm/errors'
import { afterEach, describe, expect, test, vi } from 'vitest'

async function errorBody(thrown: Error) {
  vi.resetModules()
  const { createTRPCRouter, publicProcedure } =
    await import('#/integrations/trpc/init.ts')
  const router = createTRPCRouter({
    boom: publicProcedure.query(() => {
      throw thrown
    }),
  })
  const response = await fetchRequestHandler({
    router,
    endpoint: '/api/trpc',
    req: new Request('http://localhost/api/trpc/boom'),
    createContext: () => ({ session: null, request: new Request('http://x') }),
  })
  return response.text()
}

afterEach(() => vi.unstubAllEnvs())

describe('errors sent to the browser', () => {
  test('a production build sends no code trace', async () => {
    // Workers leave NODE_ENV unset, which tRPC reads as development.
    vi.stubEnv('DEV', false)

    const body = await errorBody(new Error('Nope'))

    expect(body).toContain('Nope')
    expect(body).not.toContain('"stack"')
  })

  test('a failed database query does not send its SQL or values', async () => {
    vi.stubEnv('DEV', false)

    const body = await errorBody(
      new DrizzleQueryError(
        'select * from "user" where "email" = $1',
        ['someone@example.com'],
        new Error('connection reset'),
      ),
    )

    expect(body).toContain('Something went wrong')
    expect(body).not.toContain('select')
    expect(body).not.toContain('someone@example.com')
  })
})
