import { expect, test } from './fixtures.ts'
import {
  addItem,
  addParty,
  cancelFromList,
  chooseCancel,
  latest,
  latestBill,
  ledger,
  openNew,
  pick,
  save,
  saveAndWait,
  stockOf,
  uid,
} from './helpers.ts'

test('sale with part payment and a changed GST rate, edited and cancelled', async ({
  page,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const item = await addItem(page, `Switch ${id}`)
  const before = await ledger(page)

  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', item.name)
  await page.getByLabel('Quantity, row 1').fill('4')
  await page.getByRole('combobox', { name: 'GST rate, line 1' }).click()
  await page.getByRole('option', { name: '5%', exact: true }).click()
  await page.getByRole('textbox', { name: 'Cash received' }).fill('100')
  await save(page)

  const first = await latest(page, customer.id)
  expect(first).toMatchObject({
    totalAmount: '420.00',
    totalGstAmount: '20.00',
    outstandingAmount: '320.00',
    paymentStatus: 'Part paid',
  })
  expect(await stockOf(page, item.id)).toBe(96)

  await openNew(page, 'sales', `?edit=${first.id}`)
  await expect(page.getByLabel('Quantity, row 1')).toHaveValue('4')
  await expect(
    page.getByRole('combobox', { name: 'GST rate, line 1' }),
  ).toHaveText('5%')
  await page.getByLabel('Quantity, row 1').fill('6')
  await saveAndWait(page, 'sales.postInvoice')

  const edited = await latest(page, customer.id)
  expect(edited).toMatchObject({
    totalAmount: '630.00',
    outstandingAmount: '530.00',
  })
  expect(await stockOf(page, item.id)).toBe(94)

  await cancelFromList(page, 'sales', edited.invoiceNumber)
  await expect.poll(() => stockOf(page, item.id)).toBe(100)
  const after = await ledger(page)
  for (const name of ['Customer Receivable', 'Sales', 'Output GST', 'Cash']) {
    expect(after[name], name).toBe(before[name])
  }
})

test('purchase with part payment posts to the ledgers and blocks cancel', async ({
  page,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const supplier = await addParty(page, `Supp ${id}`, 'supplier')
  const item = await addItem(page, `Holder ${id}`)
  const before = await ledger(page)

  await openNew(page, 'purchases')
  await pick(page, 'party', supplier.name)
  await pick(page, '0-item', item.name)
  await page.getByLabel('Supplier bill no.').fill(`PB-${id}`)
  await page.getByLabel('Quantity, row 1').fill('10')
  // The payment box on a purchase is also labelled "received".
  await page.getByRole('textbox', { name: 'Cash received' }).fill('200')
  await save(page)

  expect(await latestBill(page, supplier.id)).toMatchObject({
    totalAmount: '708.00',
    outstandingAmount: '508.00',
  })
  expect(await stockOf(page, item.id)).toBe(110)
  const after = await ledger(page)
  expect(Math.abs(after['Supplier Payable'] - before['Supplier Payable'])).toBe(
    508,
  )

  await chooseCancel(page, 'purchases', `PB-${id}`)
  await expect(
    page.getByText(/has a payment or return against it/),
  ).toBeVisible()
  expect(await stockOf(page, item.id)).toBe(110)
})

test('an unpaid purchase can be edited and cancelled', async ({ page }) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const supplier = await addParty(page, `Supp ${id}`, 'supplier')
  const item = await addItem(page, `Plug ${id}`)

  await openNew(page, 'purchases')
  await pick(page, 'party', supplier.name)
  await pick(page, '0-item', item.name)
  await page.getByLabel('Supplier bill no.').fill(`PE-${id}`)
  await page.getByLabel('Quantity, row 1').fill('5')
  await save(page)
  const bill = await latestBill(page, supplier.id)

  await openNew(page, 'purchases', `?edit=${bill.id}`)
  await expect(page.getByLabel('Quantity, row 1')).toHaveValue('5')
  await page.getByLabel('Quantity, row 1').fill('8')
  await saveAndWait(page, 'purchases.postBill')
  expect(await stockOf(page, item.id)).toBe(108)

  await cancelFromList(page, 'purchases', `PE-${id}`)
  await expect.poll(() => stockOf(page, item.id)).toBe(100)
})

test('refused inputs post nothing', async ({ page, expected }) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const item = await addItem(page, `Fuse ${id}`)

  await openNew(page, 'sales')
  await pick(page, '0-item', item.name)
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/customer/i).last()).toBeVisible()

  await pick(page, 'party', customer.name)
  for (const bad of ['0', '-2', 'abc', '']) {
    await page.getByLabel('Quantity, row 1').fill(bad)
    await page.getByRole('button', { name: 'Save', exact: true }).click()
    await expect(page.getByText('Enter a quantity above 0.')).toBeVisible()
  }

  expected.push(/400 .*sales\.postInvoice/)
  await page.getByLabel('Quantity, row 1').fill('101')
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/Insufficient stock/)).toBeVisible()
  expect(await latest(page, customer.id)).toBeUndefined()
  expect(await stockOf(page, item.id)).toBe(100)
})
