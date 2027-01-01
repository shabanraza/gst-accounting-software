import { expect, test } from './fixtures.ts'
import {
  addItem,
  addParty,
  latest,
  openNew,
  pick,
  save,
  stockOf,
  uid,
} from './helpers.ts'

test('a draft is saved, reopened, saved again and finished', async ({
  page,
  expected,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const customer = await addParty(page, `Draft ${id}`, 'customer')
  const item = await addItem(page, `Socket ${id}`)
  const seller = `Seller ${id}`

  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await page.getByLabel('Quantity, row 1').fill('5')
  await page.getByLabel('Salesperson').fill(seller)
  await page.getByRole('textbox', { name: 'Cash received' }).fill('50')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved')).toBeVisible()
  expect(await stockOf(page, item.id)).toBe(100)
  expect(await latest(page, customer.id)).toBeUndefined()

  await page.goto('/app/sales', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await page.getByRole('link', { name: customer.name }).click()
  await expect(page.getByLabel('Quantity, row 1')).toHaveValue('5')
  await expect(page.getByLabel('Salesperson')).toHaveValue(seller)
  await expect(
    page.getByRole('textbox', { name: 'Cash received' }),
  ).toHaveValue('50')
  await page.getByLabel('Quantity, row 1').fill('6')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved').last()).toBeVisible()
  const draftUrl = page.url()

  await save(page)
  expect(await latest(page, customer.id)).toMatchObject({
    totalAmount: '708.00',
    outstandingAmount: '658.00',
    salesperson: seller,
  })
  expect(await stockOf(page, item.id)).toBe(94)

  // The finished draft cannot be opened again.
  expected.push(/404 .*drafts\.get/)
  await page.goto(draftUrl, { waitUntil: 'networkidle' })
  await expect(page.getByText('That draft was not found.')).toBeVisible()

  await page.goto('/app/reports/sales-by-salesperson', {
    waitUntil: 'networkidle',
  })
  const row = page.getByRole('row', { name: new RegExp(seller) })
  await expect(row).toContainText('₹708.00')
  await expect(row).toContainText('₹600.00')
})

test('a draft can be deleted', async ({ page }) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const customer = await addParty(page, `Draft ${id}`, 'customer')
  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved')).toBeVisible()

  await page.goto('/app/sales', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^Drafts/ }).click()
  const row = page.getByRole('listitem').filter({ hasText: customer.name })
  await row.getByRole('button', { name: 'Delete draft' }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(row).toHaveCount(0)
})
