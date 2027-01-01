import { expect, test } from './fixtures.ts'
import {
  addItem,
  addParty,
  cancelFromList,
  latest,
  latestBill,
  ledger,
  openNew,
  pick,
  save,
  uid,
} from './helpers.ts'

test('TCS and TDS post to their ledgers, print, and refuse a return', async ({
  page,
  expected,
}) => {
  await page.goto('/app/settings', { waitUntil: 'networkidle' })
  const setting = page.getByRole('switch', { name: 'TDS and TCS on bills' })
  await expect(setting).toBeVisible()
  if ((await setting.getAttribute('aria-checked')) !== 'true') {
    await setting.click()
    await expect(page.getByText('Settings saved')).toBeVisible()
  }
  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const supplier = await addParty(page, `Supp ${id}`, 'supplier')
  const item = await addItem(page, `Motor ${id}`)
  const before = await ledger(page)

  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await page.getByLabel('Quantity, row 1').fill('10')
  const tcs = page.getByLabel('TCS %')
  for (const bad of ['100', '-1', 'abc']) {
    await tcs.fill(bad)
    await expect(tcs).toHaveValue('')
  }
  await tcs.fill('1')
  await save(page)
  const invoice = await latest(page, customer.id)
  expect(invoice).toMatchObject({
    tcsAmount: '11.80',
    totalAmount: '1191.80',
  })
  let now = await ledger(page)
  expect(now['TCS Payable'] - (before['TCS Payable'] ?? 0)).toBeCloseTo(11.8, 2)

  await page.goto(`/app/sales/${invoice.id}/print`, {
    waitUntil: 'networkidle',
  })
  await expect(page.getByText('TCS @ 1%')).toBeVisible()

  expected.push(/400 .*returns\.postSalesReturn/)
  await page.goto('/app/sales', { waitUntil: 'networkidle' })
  await page
    .getByRole('button', { name: `Actions for ${invoice.invoiceNumber}` })
    .click()
  await page.getByRole('menuitem', { name: 'Sale return' }).click()
  await page.getByLabel(`Return quantity, ${item.name}`).fill('1')
  await page.getByRole('button', { name: 'Save return' }).click()
  await expect(page.getByText(/This invoice has TCS/)).toBeVisible()

  await openNew(page, 'purchases')
  await pick(page, 'party', supplier.name)
  await pick(page, '0-item', item.name)
  await page.getByLabel('Supplier bill no.').fill(`TDS-${id}`)
  await page.getByLabel('Quantity, row 1').fill('10')
  await page.getByLabel('TDS %').fill('2')
  await save(page)
  const bill = await latestBill(page, supplier.id)
  expect(bill).toMatchObject({ tdsAmount: '12.00', totalAmount: '696.00' })
  now = await ledger(page)
  expect(now['TDS Payable'] - (before['TDS Payable'] ?? 0)).toBeCloseTo(12, 2)

  await page.goto(`/app/purchases/${bill.id}/print`, {
    waitUntil: 'networkidle',
  })
  await expect(page.getByText('TDS @ 2%')).toBeVisible()

  await cancelFromList(page, 'sales', invoice.invoiceNumber)
  await expect
    .poll(async () => (await ledger(page))['TCS Payable'])
    .toBe(before['TCS Payable'] ?? 0)
  await cancelFromList(page, 'purchases', `TDS-${id}`)
  await expect
    .poll(async () => (await ledger(page))['TDS Payable'])
    .toBe(before['TDS Payable'] ?? 0)
})
