/** Sample data through the app's own API, and what every test checks. */
import { readFileSync } from 'node:fs'

import { expect } from '@playwright/test'
import type { Page } from '@playwright/test'

export const companyFile = new URL('./.results/company.json', import.meta.url)

export const companyId = (): string =>
  JSON.parse(readFileSync(companyFile, 'utf8')).companyId

/** Calls a tRPC procedure with the signed-in user's cookies. */
export async function trpc<T = any>(
  page: Page,
  name: string,
  input: unknown,
  kind: 'query' | 'mutation' = 'mutation',
): Promise<T> {
  const headers = { origin: new URL(page.url()).origin }
  const response =
    kind === 'query'
      ? await page.request.get(
          `/api/trpc/${name}?input=${encodeURIComponent(JSON.stringify({ json: input }))}`,
          { headers },
        )
      : await page.request.post(`/api/trpc/${name}`, {
          headers,
          data: { json: input },
        })
  const body = await response.json()
  if (body.error) {
    throw new Error(`${name}: ${body.error.json.message.slice(0, 600)}`)
  }
  return body.result.data.json as T
}

export const today = () => new Date().toLocaleDateString('en-CA')

/** A short tag, so each test's records are its own. */
export const uid = () => Math.random().toString(36).slice(2, 7)

export type Account = { id: string; systemKey: string | null; name: string }

export async function accounts(page: Page) {
  const rows = await trpc<Array<Account>>(
    page,
    'accounting.listLedgerAccounts',
    { companyId: companyId() },
    'query',
  )
  return (key: string) => rows.find((row) => row.systemKey === key)?.id ?? ''
}

export async function addParty(
  page: Page,
  name: string,
  partyType: 'customer' | 'supplier',
  extra: Record<string, unknown> = {},
) {
  const account = await accounts(page)
  return trpc<{ id: string; name: string }>(page, 'parties.create', {
    companyId: companyId(),
    name,
    partyType,
    gstin: null,
    stateCode: '27',
    creditLimit: null,
    paymentTermsDays: 30,
    receivableAccountId: account('customer_receivable'),
    payableAccountId: account('supplier_payable'),
    city: 'Pune',
    ...extra,
  })
}

export async function addItem(
  page: Page,
  name: string,
  extra: Record<string, unknown> = {},
) {
  const result = await trpc<any>(page, 'inventory.createItemWithOpening', {
    companyId: companyId(),
    name,
    itemGroup: 'General',
    hsnCode: '8536',
    gstRate: '18',
    baseUnit: 'Piece',
    purchaseRate: '60',
    saleRate: '100',
    tracksInventory: true,
    openingQuantity: '100',
    openingRate: '60',
    ...extra,
  })
  return (result.item ?? result) as { id: string; name: string }
}

/** Closing stock of an item in its base unit. */
export async function stockOf(page: Page, itemId: string) {
  const rows = await trpc<Array<{ itemId: string; quantity: string }>>(
    page,
    'inventory.listStockBalances',
    { companyId: companyId() },
    'query',
  )
  return rows
    .filter((row) => row.itemId === itemId)
    .reduce((sum, row) => sum + Number(row.quantity), 0)
}

/** Balance of each ledger, by name, as the trial balance gives it. */
export async function ledger(page: Page) {
  const data = await trpc<any>(
    page,
    'reports.accountantExport',
    { companyId: companyId() },
    'query',
  )
  const rows: Array<any> = data.trialBalance.rows ?? data.trialBalance
  return Object.fromEntries(
    rows.map((row) => [row.name ?? row.ledgerName, Number(row.balance)]),
  ) as Record<string, number>
}

export const sales = (page: Page) =>
  trpc<Array<any>>(
    page,
    'sales.list',
    { companyId: companyId(), includeLines: true, limit: 500 },
    'query',
  )

export const purchases = (page: Page) =>
  trpc<Array<any>>(
    page,
    'purchases.list',
    { companyId: companyId(), includeLines: true, limit: 500 },
    'query',
  )

/** Picks a party ('party') or a line's item ('0-item') from its lookup. */
export async function pick(page: Page, cell: string, name: string) {
  await page.locator(`[data-voucher-cell="${cell}"]`).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('combobox').fill(name)
  await dialog.getByRole('option', { name }).first().click()
  await expect(dialog).toBeHidden()
}

export async function openNew(page: Page, kind: 'sales' | 'purchases', q = '') {
  await page.goto(`/app/${kind}/new${q}`, { waitUntil: 'networkidle' })
  await expect(page.locator('[data-voucher-cell="party"]')).toBeVisible()
}

export async function chooseUnit(page: Page, unit: string) {
  await page.getByRole('combobox', { name: 'Unit, row 1' }).click()
  await page.getByRole('option', { name: unit }).click()
}

export async function save(page: Page) {
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  await expect(page.getByText(/^(Sale|Purchase) saved$/)).toBeVisible()
}

/** An edited bill saves and shows its preview; wait for the posting itself. */
export async function saveAndWait(page: Page, procedure: string) {
  const posted = page.waitForResponse((r) => r.url().includes(procedure))
  await page.getByRole('button', { name: 'Save', exact: true }).click()
  expect((await posted).status()).toBe(200)
}

/** Opens the menu of the live bill with this number and picks Cancel. */
export async function chooseCancel(
  page: Page,
  kind: 'sales' | 'purchases',
  number: string,
) {
  await page.goto(`/app/${kind}`, { waitUntil: 'networkidle' })
  // An edited bill leaves its cancelled original in the list.
  await page
    .getByRole('row')
    .filter({ hasText: number, hasNotText: 'Cancelled' })
    .getByRole('button', { name: `Actions for ${number}` })
    .click()
  const name = kind === 'sales' ? 'Cancel sale' : 'Cancel purchase'
  await page.getByRole('menuitem', { name }).click()
}

export async function cancelFromList(
  page: Page,
  kind: 'sales' | 'purchases',
  number: string,
) {
  await chooseCancel(page, kind, number)
  const name = kind === 'sales' ? 'Cancel sale' : 'Cancel purchase'
  await page.getByRole('button', { name }).click()
}

export const latest = async (page: Page, partyId: string) =>
  (await sales(page)).find((row) => row.customerId === partyId)

export const latestBill = async (page: Page, partyId: string) =>
  (await purchases(page)).find((row) => row.supplierId === partyId)
