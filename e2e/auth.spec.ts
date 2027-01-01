/** Email confirmation and Google sign-in, on the server with fake providers. */
import type { Page } from '@playwright/test'

import { expect, test } from './fixtures.ts'
import { authBaseURL } from './playwright.config.ts'
import { uid } from './helpers.ts'

test.use({ baseURL: authBaseURL, storageState: { cookies: [], origins: [] } })

const password = 'E2e-password-123'
const freshEmail = () => `auth-${uid()}@example.com`

async function signUp(page: Page, email: string) {
  await page.goto('/signup', { waitUntil: 'networkidle' })
  await page.getByLabel('Full name').fill('New Owner')
  await page.getByLabel('Email', { exact: true }).fill(email)
  await page.getByLabel('Password').fill(password)
  await page.getByRole('button', { name: 'Create account' }).click()
  await page.waitForURL(/verify-email/)
}

async function linksSentTo(page: Page, email: string) {
  const response = await page.request.get('/__e2e/outbox')
  const outbox: Array<{ to: string; html: string }> = await response.json()
  return outbox
    .filter((mail) => mail.to === email)
    .map((mail) =>
      /href="([^"]+)"/.exec(mail.html)![1].replaceAll('&amp;', '&'),
    )
}

/** Google's consent screen, replaced: it sends the browser straight back. */
async function fakeGoogle(page: Page, email: string) {
  const profile = { sub: `g-${email}`, email, email_verified: true, name: 'G' }
  const code = Buffer.from(JSON.stringify(profile)).toString('base64url')
  await page.route('https://accounts.google.com/**', (route) => {
    const asked = new URL(route.request().url())
    const back = new URL(asked.searchParams.get('redirect_uri')!)
    back.searchParams.set('code', code)
    back.searchParams.set('state', asked.searchParams.get('state')!)
    return route.fulfill({
      contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(back.href)})</script>`,
    })
  })
}

test('a new account confirms its email before using the app', async ({
  page,
  expected,
}) => {
  // Opening the app directly asks for the workspace, which is refused.
  expected.push(/403 .*companies\.ensureWorkspace/)
  const email = freshEmail()
  await signUp(page, email)
  await expect(page.getByText('Check your email')).toBeVisible()
  await expect(page.getByText(email)).toBeVisible()
  expect(await linksSentTo(page, email)).toHaveLength(1)

  await page.goto('/app/dashboard')
  await page.waitForURL(/verify-email/)
  await page.goto('/onboarding')
  await page.waitForURL(/verify-email/)

  await page.getByRole('button', { name: 'I have confirmed' }).click()
  await expect(page.getByRole('alert')).toHaveText(/not confirmed yet/)

  await page.getByRole('button', { name: 'Resend email' }).click()
  await expect(page.getByRole('status')).toHaveText(/sent/)
  const links = await linksSentTo(page, email)
  expect(links).toHaveLength(2)

  await page.goto(links[1])
  await page.waitForURL(/onboarding/)
})

test('a link opened on another device lets the waiting tab in', async ({
  page,
  browser,
}) => {
  const email = freshEmail()
  await signUp(page, email)
  const [link] = await linksSentTo(page, email)

  const other = await browser.newContext()
  const phone = await other.newPage()
  await phone.goto(link)
  await phone.waitForURL(/onboarding/)
  await other.close()

  await page.getByRole('button', { name: 'I have confirmed' }).click()
  await page.waitForURL(/onboarding/)
})

test('a bad or expired link says so and offers another', async ({ page }) => {
  await page.goto('/verify-email?error=TOKEN_EXPIRED', {
    waitUntil: 'networkidle',
  })
  await expect(
    page.getByText('This confirmation link has expired.'),
  ).toBeVisible()
  await page.getByLabel('Email').fill(freshEmail())
  await page.getByRole('button', { name: 'Resend email' }).click()
  await expect(page.getByRole('status')).toHaveText(/sent/)

  await page.goto('/api/auth/verify-email?token=junk&callbackURL=/verify-email')
  await expect(
    page.getByText('This confirmation link is not valid.'),
  ).toBeVisible()
})

test('Continue with Google signs a new person in', async ({ page }) => {
  await fakeGoogle(page, freshEmail())
  await page.goto('/login', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Continue with Google' }).click()
  await page.waitForURL(/onboarding/)
})

test('Google does not take over an unconfirmed password account', async ({
  page,
}) => {
  const email = freshEmail()
  await signUp(page, email)
  await page.context().clearCookies()
  await fakeGoogle(page, email)

  await page.goto('/signup', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Sign up with Google' }).click()
  await page.waitForURL(/login\?error=account_not_linked/)
  await expect(page.getByRole('alert')).toHaveText(/password/)
  await page.getByRole('link', { name: 'Send confirmation email' }).click()
  await page.waitForURL(/verify-email/)
})

test('the screens fit a phone', async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 740 })
  for (const path of ['/login', '/signup', '/verify-email']) {
    await page.goto(path, { waitUntil: 'networkidle' })
    await expect(page.locator('form')).toBeAttached()
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - window.innerWidth,
    )
    expect(overflow, path).toBeLessThanOrEqual(0)
    await page.screenshot({
      path: `e2e/.results/auth${path.replace('/', '-')}.png`,
    })
  }
})
