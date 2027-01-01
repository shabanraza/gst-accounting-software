import { createEnv } from '@t3-oss/env-core'
import { z } from 'zod'

export const env = createEnv({
  server: {
    SERVER_URL: z.string().url().optional(),
    /** HMAC key for public invoice links (`/i/<token>`); read via process.env. */
    INVOICE_LINK_SECRET: z.string().min(32).optional(),
    /** ISO date; see `needsEmailVerification`. Read via process.env. */
    EMAIL_VERIFICATION_REQUIRED_FROM: z.string().optional(),
  },

  /**
   * The prefix that client-side variables must have. This is enforced both at
   * a type-level and at runtime.
   */
  clientPrefix: 'VITE_',

  client: {
    VITE_APP_TITLE: z.string().min(1).optional(),
    VITE_REQUIRE_AUTH: z.enum(['true', 'false']).optional(),
    VITE_ENABLE_GOOGLE_AUTH: z.enum(['true', 'false']).optional(),
    VITE_GA_MEASUREMENT_ID: z.string().min(1).optional(),
    VITE_GOOGLE_SITE_VERIFICATION: z.string().min(1).optional(),
    VITE_PUBLIC_SENTRY_DSN: z.string().min(1).optional(),
    VITE_TURNSTILE_SITE_KEY: z.string().min(1).optional(),
  },

  /**
   * What object holds the environment variables at runtime. This is usually
   * `process.env` or `import.meta.env`.
   */
  runtimeEnv: import.meta.env,

  /**
   * By default, this library will feed the environment variables directly to
   * the Zod validator.
   *
   * This means that if you have an empty string for a value that is supposed
   * to be a number (e.g. `PORT=` in a ".env" file), Zod will incorrectly flag
   * it as a type mismatch violation. Additionally, if you have an empty string
   * for a value that is supposed to be a string with a default value (e.g.
   * `DOMAIN=` in an ".env" file), the default value will never be applied.
   *
   * In order to solve these issues, we recommend that all new projects
   * explicitly specify this option as true.
   */
  emptyStringAsUndefined: true,
})
