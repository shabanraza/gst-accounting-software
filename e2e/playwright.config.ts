/**
 * End-to-end tests: `bun run e2e`. The app is served by `e2e/vite.config.ts`
 * with every repository in memory, so one server process holds the data for
 * the whole run and the tests go one at a time.
 *
 * `@playwright/test` is pinned to the version whose Chromium is already on the
 * build machines; elsewhere run `bunx playwright install chromium` once.
 */
import { fileURLToPath } from 'node:url'

import { defineConfig, devices } from '@playwright/test'

const port = Number(process.env.E2E_PORT ?? 3400)
const baseURL = `http://localhost:${port}`
/** A second server with email and Google "configured" against fakes. */
export const authBaseURL = `http://localhost:${port + 1}`

export const storageState = fileURLToPath(
  new URL('./.results/owner.json', import.meta.url),
)

export default defineConfig({
  testDir: '.',
  outputDir: './.results/output',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 15_000 },
  reporter: [['list']],
  use: {
    baseURL,
    trace: 'off',
    screenshot: 'only-on-failure',
    actionTimeout: 20_000,
    navigationTimeout: 60_000,
  },
  projects: [
    { name: 'setup', testMatch: /global\.setup\.ts/ },
    {
      name: 'desktop',
      testMatch: /.*\.spec\.ts/,
      dependencies: ['setup'],
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 1440, height: 900 },
        storageState,
      },
    },
  ],
  webServer: [
    server(port, {
      RESEND_API_KEY: '',
      EMAIL_VERIFICATION_REQUIRED_FROM: '',
      GOOGLE_CLIENT_ID: '',
      GOOGLE_CLIENT_SECRET: '',
    }),
    server(port + 1, {
      E2E_FAKE_PROVIDERS: '1',
      BETTER_AUTH_URL: authBaseURL,
      BETTER_AUTH_SECRET: 'e2e-only-better-auth-secret-0123456789',
      RESEND_API_KEY: 'e2e-fake',
      EMAIL_VERIFICATION_REQUIRED_FROM: '2000-01-01T00:00:00Z',
      GOOGLE_CLIENT_ID: 'e2e-fake-client',
      GOOGLE_CLIENT_SECRET: 'e2e-fake-secret',
    }),
  ],
})

function server(serverPort: number, env: Record<string, string>) {
  return {
    command: `bunx vite dev --port ${serverPort} --strictPort -c e2e/vite.config.ts`,
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    url: `http://localhost:${serverPort}/signup`,
    // Never reuse a server: it may hold a real database connection.
    reuseExistingServer: false,
    timeout: 120_000,
    // Blank wins over a `.env` file, so no run can reach a real database.
    env: {
      DATABASE_URL: '',
      VITE_REQUIRE_AUTH: 'true',
      INVOICE_LINK_SECRET: 'e2e-only-invoice-link-secret',
      ...env,
    },
  }
}
