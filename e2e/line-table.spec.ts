import { expect, test } from './fixtures.ts'
import { addItem, openNew, pick, uid } from './helpers.ts'

test('rows can be added together, copied, moved and deleted', async ({
  page,
}) => {
  await page.goto('/app/dashboard')
  const id = uid()
  await addItem(page, `Aaa ${id}`)
  await addItem(page, `Bbb ${id}`)
  await openNew(page, 'sales')

  await page.getByRole('button', { name: 'Add many' }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Search items').fill(id)
  await dialog.getByRole('checkbox', { name: `Aaa ${id}` }).click()
  await dialog.getByRole('checkbox', { name: `Bbb ${id}` }).click()
  await dialog.getByLabel(`Quantity of Bbb ${id}`).fill('3')
  await dialog.getByRole('button', { name: /^Add 2/ }).click()
  await expect(page.getByLabel('Quantity, row 2')).toHaveValue('3')

  const action = async (row: number, name: string) => {
    await page.getByRole('button', { name: `Row ${row} actions` }).click()
    await page.getByRole('menuitem', { name }).click()
  }
  await action(1, 'Duplicate')
  await expect(page.getByLabel('Quantity, row 3')).toHaveValue('3')
  await action(3, 'Move up')
  await expect(page.getByLabel('Quantity, row 2')).toHaveValue('3')
  await action(2, 'Delete')
  await expect(page.getByLabel('Quantity, row 2')).toHaveValue('1')
})

test('a hidden column is skipped by the Enter key', async ({ page }) => {
  await page.goto('/app/dashboard')
  const item = await addItem(page, `Nail ${uid()}`)
  await openNew(page, 'sales')
  await page.getByRole('button', { name: 'Choose columns' }).click()
  await page.getByRole('menuitemcheckbox', { name: 'Discount' }).click()
  await pick(page, '0-item', item.name)
  await page.getByLabel('Rate, row 1').press('Enter')
  await expect(page.locator('[data-voucher-cell="1-item"]')).toBeFocused()
})
