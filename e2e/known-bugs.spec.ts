/**
 * Bugs found by testing and not yet fixed. Each test describes the right
 * behaviour and is marked `test.fail()`. When its bug is fixed Playwright
 * reports an unexpected pass: delete the marker and move the test beside the
 * others for that feature.
 */
import { expect, test } from './fixtures.ts'
import { pdf } from './files.ts'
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

const attachmentSection = 'GST, godown, series & attachment'

test('a draft keeps a newly typed invoice series', async ({ page }) => {
  test.fail()
  await page.goto('/app/dashboard')
  const customer = await addParty(page, `Cust ${uid()}`, 'customer')
  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await page.getByRole('button', { name: attachmentSection }).click()
  await page.getByRole('combobox', { name: 'Invoice series' }).click()
  await page.getByRole('option', { name: 'New series…' }).click()
  await page.getByLabel('New series prefix').fill('EXP')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await expect(page.getByText('Draft saved')).toBeVisible()

  await page.goto('/app/sales', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: /^Drafts/ }).click()
  await page.getByRole('link', { name: customer.name }).click()
  await page.getByRole('button', { name: attachmentSection }).click()
  await expect(page.getByLabel('New series prefix')).toHaveValue('EXP', {
    timeout: 5_000,
  })
})

test('the items table of an invoice with TCS totals its own rows', async ({
  page,
}) => {
  test.fail()
  await page.goto('/app/settings', { waitUntil: 'networkidle' })
  const setting = page.getByRole('switch', { name: 'TDS and TCS on bills' })
  if ((await setting.getAttribute('aria-checked')) !== 'true') {
    await setting.click()
    await expect(page.getByText('Settings saved')).toBeVisible()
  }
  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const item = await addItem(page, `Pump ${id}`)
  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await page.getByLabel('Quantity, row 1').fill('10')
  await page.getByLabel('TCS %').fill('1')
  await save(page)
  const invoice = await latest(page, customer.id)

  await page.goto(`/app/sales/${invoice.id}/print`, {
    waitUntil: 'networkidle',
  })
  const totalRow = page.getByRole('row', { name: /^Total ₹/ })
  await expect(totalRow.getByRole('cell').last()).toHaveText('₹1,180.00', {
    timeout: 5_000,
  })
})

test('a short stock warning on a Box line says which unit it counts', async ({
  page,
}) => {
  test.fail()
  await page.goto('/app/dashboard')
  const item = await addItem(page, `Reel ${uid()}`, {
    alternateUnit: 'Box',
    conversionFactor: '10',
  })
  await openNew(page, 'sales')
  await pick(page, '0-item', item.name)
  await chooseUnit(page, 'Box')
  await page.getByLabel('Quantity, row 1').fill('11')
  // 100 pieces in stock, 110 asked for.
  await expect(page.getByText(/Only 100 Piece|Only 10 Box/)).toBeVisible({
    timeout: 5_000,
  })
})

test('a chosen file is still shown after its section is closed', async ({
  page,
}) => {
  test.fail()
  await page.goto('/app/dashboard')
  await openNew(page, 'sales')
  const section = page.getByRole('button', { name: attachmentSection })
  await section.click()
  await page.locator('#bill-attachment').setInputFiles(pdf)
  await section.click()
  await expect(page.locator('#bill-attachment')).toHaveCount(0)
  await section.click()
  // The file is still held and would be uploaded, but the field looks empty.
  expect(
    await page
      .locator('#bill-attachment')
      .evaluate((input) => (input as HTMLInputElement).files?.length),
  ).toBe(1)
})

test('a refused purchase save logs no console error', async ({
  page,
  expected,
}) => {
  test.fail()
  await page.goto('/app/dashboard')
  const id = uid()
  const supplier = await addParty(page, `Supp ${id}`, 'supplier')
  const item = await addItem(page, `Rod ${id}`)
  expected.push(/409 .*purchases\.postBill/)

  for (const attempt of [1, 2]) {
    await openNew(page, 'purchases')
    await pick(page, 'party', supplier.name)
    await pick(page, '0-item', item.name)
    await page.getByLabel('Supplier bill no.').fill(`DUP-${id}`)
    if (attempt === 1) await save(page)
  }
  const refused = page.waitForResponse((r) =>
    r.url().includes('purchases.postBill'),
  )
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  expect((await refused).status()).toBe(409)
  await page.waitForTimeout(1_000)
})
