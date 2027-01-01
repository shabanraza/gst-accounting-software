import { expect, test } from './fixtures.ts'
import { addParty, latest, openNew, pick, save, uid } from './helpers.ts'

test('batches come in on purchases and go out soonest expiry first', async ({
  page,
  expected,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const supplier = await addParty(page, `Supp ${id}`, 'supplier')
  const customer = await addParty(page, `Cust ${id}`, 'customer')
  const name = `Syrup ${id}`

  await page.goto('/app/masters/items?new=true', { waitUntil: 'networkidle' })
  await page.getByLabel('Item name').fill(name)
  await page.getByLabel('HSN code').fill('3004')
  await page.getByRole('button', { name: 'Stock details' }).click()
  await page.getByLabel('Keep stock by batch and expiry').click()
  await page.getByRole('button', { name: 'Save item' }).click()
  await expect(page.getByText(name).first()).toBeVisible()

  for (const [batch, expiry] of [
    ['LATE', '2029-12-31'],
    ['SOON', '2028-06-30'],
  ]) {
    await openNew(page, 'purchases')
    await pick(page, 'party', supplier.name)
    await pick(page, '0-item', name)
    await page.getByLabel('Supplier bill no.').fill(`${batch}-${id}`)
    await page.getByLabel('Quantity, row 1').fill('5')
    await page.getByLabel('Rate, row 1').fill('10')
    await page.getByLabel('Batch number, row 1').fill(batch)
    await page.getByLabel('Expiry date, row 1').fill(expiry)
    await save(page)
  }

  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', name)
  await page.getByLabel('Quantity, row 1').fill('2')
  await page.getByLabel('Rate, row 1').fill('20')
  await save(page)

  await page.goto('/app/expiry', { waitUntil: 'networkidle' })
  const left = (batch: string) =>
    page.getByRole('row').filter({ hasText: name }).filter({ hasText: batch })
  await expect(left('SOON')).toContainText('3 ')
  await expect(left('LATE')).toContainText('5 ')

  // More than the chosen batch holds is refused.
  expected.push(/400 .*sales\.postInvoice/)
  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  await pick(page, '0-item', name)
  await page.getByLabel('Quantity, row 1').fill('4')
  await page.getByLabel('Rate, row 1').fill('20')
  await page.getByRole('combobox', { name: 'Batch, row 1' }).click()
  await page.getByRole('option', { name: /^SOON/ }).click()
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/SOON has only 3 left/)).toBeVisible()

  // One invoice drawing on two batches can be returned batch by batch.
  await openNew(page, 'sales')
  await pick(page, 'party', customer.name)
  for (const [row, batch] of ['SOON', 'LATE'].entries()) {
    await pick(page, `${row}-item`, name)
    await page.getByLabel(`Quantity, row ${row + 1}`).fill('1')
    await page.getByLabel(`Rate, row ${row + 1}`).fill('20')
    await page.getByRole('combobox', { name: `Batch, row ${row + 1}` }).click()
    await page.getByRole('option', { name: new RegExp(`^${batch}`) }).click()
  }
  await save(page)
  const invoice = await latest(page, customer.id)
  await page.goto('/app/sales', { waitUntil: 'networkidle' })
  await page
    .getByRole('button', { name: `Actions for ${invoice.invoiceNumber}` })
    .click()
  await page.getByRole('menuitem', { name: 'Sale return' }).click()
  await page.getByLabel(`Return quantity, ${name}`).last().fill('1')
  await page.getByRole('button', { name: 'Save return' }).click()
  await page.goto('/app/expiry', { waitUntil: 'networkidle' })
  await expect(left('SOON')).toContainText('2 ')
  await expect(left('LATE')).toContainText('5 ')
})
