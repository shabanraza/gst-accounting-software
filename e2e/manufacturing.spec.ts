import { expect, test } from './fixtures.ts'
import { addItem, uid } from './helpers.ts'

test('an item is manufactured from materials and cancelled', async ({
  page,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  const cloth = await addItem(page, `Cloth ${id}`)
  const shirt = await addItem(page, `Shirt ${id}`)

  await page.goto('/app/manufacturing', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'Manufacture item' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'Manufacture item' })
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByText('Enter the quantity made')).toBeVisible()
  await dialog.getByRole('combobox', { name: 'Item made' }).click()
  await page.getByRole('option', { name: shirt.name }).click()
  await dialog.getByLabel('Quantity made').fill('2')
  await dialog.getByText('Choose material').click()
  await page.getByRole('option', { name: cloth.name }).click()
  await dialog.getByLabel('Quantity of material 1').fill('3')
  await dialog.getByLabel('Labour and other costs').fill('150')
  await page.screenshot({ path: 'e2e/.results/manufacturing-dialog.png' })
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  const row = page.getByRole('row', { name: new RegExp(shirt.name) })
  await expect(row).toContainText(`3 Piece ${cloth.name}`)
  await expect(row).toContainText('Other costs ₹150.00')
  await page.screenshot({ path: 'e2e/.results/manufacturing.png' })
  await row.getByRole('button', { name: /^Cancel MFG/ }).click()
  await page.getByRole('button', { name: 'Cancel entry' }).click()
  await expect(row).toContainText('Cancelled')
})
