import { expect, test } from './fixtures.ts'

test('other income is recorded, listed and cancelled', async ({ page }) => {
  await page.goto('/app/other-income', { waitUntil: 'networkidle' })
  await page.getByRole('button', { name: 'New income' }).first().click()
  const dialog = page.getByRole('dialog', { name: 'New income' })
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog.getByText('Enter the amount')).toBeVisible()
  await dialog.getByRole('combobox', { name: 'Category' }).click()
  await page.getByRole('option', { name: 'Rent received' }).click()
  await dialog.getByLabel('Amount').fill('2500')
  await dialog.getByRole('button', { name: 'Save' }).click()
  await expect(dialog).toBeHidden()

  const row = page.getByRole('row', { name: /Rent received/ })
  await expect(row).toContainText('₹2,500.00')
  await row.getByRole('button', { name: /^Actions for/ }).click()
  await page.getByRole('menuitem', { name: 'Cancel income' }).click()
  await page.getByRole('button', { name: 'Cancel income' }).click()
  await expect(row).toContainText('Cancelled')
  await page.screenshot({ path: 'e2e/.results/other-income.png' })
})
