import { writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'

import { expect, test as setup } from '@playwright/test'

import { storageState } from './playwright.config.ts'
import { companyFile, trpc } from './helpers.ts'

setup('sign up an owner and create a company', async ({ page }) => {
  setup.setTimeout(180_000)
  await page.goto('/signup', { waitUntil: 'networkidle' })
  for (const input of await page.locator('input:visible').all()) {
    const type = await input.getAttribute('type')
    if (type === 'checkbox') continue
    await input.fill(
      type === 'email'
        ? `e2e-${Date.now()}@example.com`
        : type === 'password'
          ? 'E2e-password-123'
          : 'E2E Owner',
    )
  }
  await page.locator('form button[type=submit]').first().click()
  await page.waitForURL(/onboarding/)

  const created = await trpc<{ id?: string; company?: { id: string } }>(
    page,
    'companies.createWithSetup',
    {
      legalName: 'E2E Traders (sample)',
      tradeName: 'E2E Traders (sample)',
      gstin: '27AAAAA0000A1Z5',
      stateCode: '27',
      financialYearStart: '2026-04-01',
      businessType: 'trading',
      addressLine1: 'Shop 12, Sample Market',
      city: 'Pune',
      pincode: '411001',
    },
  )
  const companyId = created.id ?? created.company?.id
  expect(companyId).toBeTruthy()
  await trpc(page, 'companies.ensureWorkspace', {
    preferredCompanyId: companyId,
  })
  await page.goto('/app/dashboard')
  await page.context().storageState({ path: storageState })
  writeFileSync(
    fileURLToPath(companyFile),
    JSON.stringify({ companyId }, null, 2),
  )
})
