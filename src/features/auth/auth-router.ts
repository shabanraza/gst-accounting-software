import { isGoogleConfigured } from '#/features/auth/email-verification-service.ts'
import { publicProcedure } from '#/integrations/trpc/init.ts'

import type { TRPCRouterRecord } from '@trpc/server'

export function createAuthRouter() {
  return {
    /** Read at run time, so adding the secrets needs no rebuild. */
    providers: publicProcedure.query(() => ({
      google: isGoogleConfigured(process.env),
    })),
    verification: publicProcedure.query(({ ctx }) => ({
      required: ctx.session?.user.mustVerifyEmail === true,
    })),
  } satisfies TRPCRouterRecord
}
