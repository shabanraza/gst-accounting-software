import { expect, test } from './fixtures.ts'
import {
  addItem,
  addParty,
  chooseUnit,
  latest,
  openNew,
  pick,
  save,
  uid,
} from './helpers.ts'

import type { Page } from '@playwright/test'

test.use({ viewport: { width: 375, height: 812 } })

async function noSidewaysScroll(page: Page, where: string) {
  await expect
    .poll(
      () =>
        page.evaluate(
          () =>
            document.documentElement.scrollWidth -
            document.documentElement.clientWidth,
        ),
      { message: where },
    )
    .toBeLessThanOrEqual(0)
}

test('the new screens fit a 375px phone', async ({ page }) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const supplier = await addParty(page, `Supp ${id}`, 'supplier')
  const item = await addItem(page, `Long item name for a phone ${id}`, {
    alternateUnit: 'Box',
    conversionFactor: '10',
  })

  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await chooseUnit(page, 'Box')
  await page.getByRole('button', { name: 'Charges & notes' }).click()
  await page
    .getByRole('button', { name: 'GST, godown, series & attachment' })
    .click()
  await noSidewaysScroll(page, 'new sale')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved')).toBeVisible()
  await save(page)
  await noSidewaysScroll(page, 'saved sheet')
  const invoice = await latest(page, customer.id)

  await openNew(page, 'purchases')
  await pick(page, 'party', supplier.name)
  await pick(page, '0-item', item.name)
  await noSidewaysScroll(page, 'new purchase')

  for (const path of [
    '/app/sales',
    `/app/sales?view=${invoice.id}`,
    '/app/settings',
    `/app/masters/items/${item.id}`,
    '/app/reports/sales-by-salesperson',
    '/app/sales/counter',
  ]) {
    await page.goto(path, { waitUntil: 'networkidle' })
    await noSidewaysScroll(page, path)
  }
})
