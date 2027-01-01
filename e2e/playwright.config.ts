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
  webServer: {
    command: `bunx vite dev --port ${port} --strictPort -c e2e/vite.config.ts`,
    cwd: fileURLToPath(new URL('..', import.meta.url)),
    url: `${baseURL}/signup`,
    // Never reuse a server: it may hold a real database connection.
    reuseExistingServer: false,
    timeout: 120_000,
    // Blank wins over a `.env` file, so no run can reach a real database.
    env: {
      DATABASE_URL: '',
      VITE_REQUIRE_AUTH: 'true',
      RESEND_API_KEY: '',
      INVOICE_LINK_SECRET: 'e2e-only-invoice-link-secret',
    },
  },
})
