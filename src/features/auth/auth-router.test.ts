import { afterEach, describe, expect, test, vi } from 'vitest'

import { createAuthRouter } from '#/features/auth/auth-router.ts'
import {
  createTRPCRouter,
  protectedProcedure,
} from '#/integrations/trpc/init.ts'
import type { TRPCContext } from '#/integrations/trpc/init.ts'

const router = createTRPCRouter({
  auth: createTRPCRouter(createAuthRouter()),
  secret: protectedProcedure.query(() => 'ok'),
})

function caller(mustVerifyEmail?: boolean) {
  const context: TRPCContext = {
    request: new Request('http://localhost'),
    session:
      mustVerifyEmail === undefined
        ? null
        : {
            user: {
              id: 'u1',
              email: 'a@example.test',
              name: 'A',
              mustVerifyEmail,
            },
            session: { id: 's1', userId: 'u1' },
          },
  }
  return router.createCaller(context)
}

afterEach(() => vi.unstubAllEnvs())

describe('auth.providers', () => {
  test('offers Google only when both secrets are set', async () => {
    vi.stubEnv('GOOGLE_CLIENT_ID', 'id')
    vi.stubEnv('GOOGLE_CLIENT_SECRET', '')
    expect(await caller().auth.providers()).toEqual({ google: false })

    vi.stubEnv('GOOGLE_CLIENT_SECRET', 'secret')
    expect(await caller().auth.providers()).toEqual({ google: true })
  })
})

describe('email verification gate', () => {
  test('reports whether the signed-in user still has to verify', async () => {
    expect(await caller(true).auth.verification()).toEqual({ required: true })
    expect(await caller(false).auth.verification()).toEqual({
      required: false,
    })
    expect(await caller().auth.verification()).toEqual({ required: false })
  })

  test('refuses protected procedures until the email is verified', async () => {
    await expect(caller(true).secret()).rejects.toMatchObject({
      code: 'FORBIDDEN',
    })
    await expect(caller(false).secret()).resolves.toBe('ok')
  })
})
