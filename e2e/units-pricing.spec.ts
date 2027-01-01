import { expect, test } from './fixtures.ts'
import {
  addItem,
  addParty,
  chooseUnit,
  latest,
  latestBill,
  openNew,
  pick,
  save,
  stockOf,
  uid,
} from './helpers.ts'

const boxed = {
  alternateUnit: 'Box',
  conversionFactor: '10',
  saleRate: '20',
  wholesaleRate: '15',
  purchaseRate: '12',
  openingRate: '12',
}

test('second unit on a sale, its return and a purchase moves base stock', async ({
  page,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const supplier = await addParty(page, `Supp ${id}`, 'supplier')
  const item = await addItem(page, `Cable ${id}`, boxed)

  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await chooseUnit(page, 'Box')
  await expect(page.getByLabel('Rate, row 1')).toHaveValue('200.00')
  await page.getByLabel('Quantity, row 1').fill('3')
  await save(page)
  const invoice = await latest(page, customer.id)
  expect(invoice.lines[0]).toMatchObject({ unit: 'Box', unitFactor: '10' })
  expect(await stockOf(page, item.id)).toBe(70)

  await page.goto('/app/sales', { waitUntil: 'networkidle' })
  await page
    .getByRole('button', { name: `Actions for ${invoice.invoiceNumber}` })
    .click()
  await page.getByRole('menuitem', { name: 'Sale return' }).click()
  await page.getByLabel(`Return quantity, ${item.name}`).fill('1')
  await page.getByRole('button', { name: 'Save return' }).click()
  await expect.poll(() => stockOf(page, item.id)).toBe(80)

  await openNew(page, 'purchases')
  await pick(page, 'party', supplier.name)
  await pick(page, '0-item', item.name)
  await page.getByLabel('Supplier bill no.').fill(`BX-${id}`)
  await chooseUnit(page, 'Box')
  await expect(page.getByLabel('Rate, row 1')).toHaveValue('120.00')
  await page.getByLabel('Quantity, row 1').fill('2')
  await save(page)
  expect(await latestBill(page, supplier.id)).toMatchObject({
    totalAmount: '283.20',
  })
  expect(await stockOf(page, item.id)).toBe(100)
})

test('a wholesale customer gets the wholesale rate, in either unit', async ({
  page,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const wholesale = await addParty(page, `Whole ${id}`, 'customer', {
    wholesalePrice: true,
  })
  const retail = await addParty(page, `Retail ${id}`, 'customer')
  const item = await addItem(page, `Wire ${id}`, boxed)
  const rate = page.getByLabel('Rate, row 1')

  await openNew(page, 'sales')
  await pick(page, '0-item', item.name)
  await expect(rate).toHaveValue('20')
  await pick(page, 'party', wholesale.name)
  await expect(rate).toHaveValue('15')
  await chooseUnit(page, 'Box')
  await expect(rate).toHaveValue('150.00')
  await pick(page, 'party', retail.name)
  await expect(rate).toHaveValue('200.00')
})

test('counter billing sells in the second unit', async ({ page }) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const item = await addItem(page, `Tape ${id}`, boxed)

  await page.goto('/app/sales/counter', { waitUntil: 'networkidle' })
  const scan = page.getByRole('combobox', { name: 'Scan or search an item' })
  await scan.fill(item.name)
  await page.getByRole('option', { name: item.name }).first().click()
  await chooseUnit(page, 'Box')
  await page.getByRole('button', { name: /Save & new/ }).click()
  await expect.poll(() => stockOf(page, item.id)).toBe(90)
})
