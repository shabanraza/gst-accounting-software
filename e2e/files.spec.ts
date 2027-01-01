import { readFileSync } from 'node:fs'

import { expect, test } from './fixtures.ts'
import { notAPicture, pdf, png } from './files.ts'
import {
  addItem,
  addParty,
  latest,
  openNew,
  pick,
  save,
  saveAndWait,
  uid,
} from './helpers.ts'

test('a signature shows on the invoice, also in print', async ({ page }) => {
  await page.goto('/app/settings', { waitUntil: 'networkidle' })
  await page.locator('#company-signature').setInputFiles(notAPicture)
  await expect(page.getByText('Could not read this picture')).toBeVisible()
  await page.locator('#company-signature').setInputFiles(png)
  await expect(page.getByText('Signature saved')).toBeVisible()

  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const item = await addItem(page, `Lamp ${id}`)
  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await save(page)
  const invoice = await latest(page, customer.id)

  await page.goto(`/app/sales/${invoice.id}/print`, {
    waitUntil: 'networkidle',
  })
  await page.emulateMedia({ media: 'print' })
  await expect(page.locator('img[src^="data:image/png"]')).toBeVisible()
})

test('an item photo is saved and shown on the item', async ({ page }) => {
  await page.goto('/app/dashboard')
  const item = await addItem(page, `Photo ${uid()}`)
  await page.goto(`/app/masters/items/${item.id}`, {
    waitUntil: 'networkidle',
  })
  await page.getByRole('button', { name: 'Edit', exact: true }).click()
  await page.locator('#item-photo').setInputFiles(png)
  await expect(page.getByRole('img', { name: 'Photo' })).toBeVisible()
  await page.getByRole('button', { name: 'Save item' }).click()
  await expect(page.getByText('Item updated.')).toBeVisible()
  await page.reload({ waitUntil: 'networkidle' })
  await expect(
    page.locator('main img[src^="data:image/jpeg"]').first(),
  ).toBeVisible()
})

test('a file attached to a sale downloads, and survives an edit', async ({
  page,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const item = await addItem(page, `Fan ${id}`)

  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await page
    .getByRole('button', { name: 'GST, godown, series & attachment' })
    .click()
  await page.locator('#bill-attachment').setInputFiles(pdf)
  await save(page)

  const button = page.getByRole('button', { name: pdf.name })
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    button.click(),
  ])
  expect(download.suggestedFilename()).toBe(pdf.name)
  expect(readFileSync(await download.path()).equals(pdf.buffer)).toBe(true)

  const first = await latest(page, customer.id)
  await openNew(page, 'sales', `?edit=${first.id}`)
  await expect(page.getByLabel('Quantity, row 1')).toHaveValue('1')
  await page.getByLabel('Quantity, row 1').fill('2')
  await saveAndWait(page, 'sales.postInvoice')
  const edited = await latest(page, customer.id)
  await page.goto(`/app/sales?view=${edited.id}`, { waitUntil: 'networkidle' })
  await expect(page.getByRole('button', { name: pdf.name })).toBeVisible()
})

test('a file that is not a photo or PDF is refused; the sale stays', async ({
  page,
  expected,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const item = await addItem(page, `Bell ${id}`)
  expected.push(/400 .*documents\.uploadSaleAttachment/)

  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await page
    .getByRole('button', { name: 'GST, godown, series & attachment' })
    .click()
  await page.locator('#bill-attachment').setInputFiles(notAPicture)
  await save(page)
  await expect(page.getByText('Attach a photo or PDF')).toBeVisible()
  expect(await latest(page, customer.id)).toBeTruthy()
})
