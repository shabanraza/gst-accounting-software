import { drizzle } from 'drizzle-orm/pg-proxy'
import { describe, expect, test } from 'vitest'

import * as schema from '#/db/schema.ts'
import { DrizzlePurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { DrizzleSalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'

function recordingDatabase() {
  const queries: Array<string> = []
  const database = drizzle(
    async (query) => {
      queries.push(query)
      return { rows: [] }
    },
    { schema },
  )
  return { database, queries }
}

describe('document row locks', () => {
  test('sales invoice lockById selects the header FOR UPDATE', async () => {
    const { database, queries } = recordingDatabase()
    await new DrizzleSalesInvoiceRepository(database).lockById(
      crypto.randomUUID(),
    )
    expect(queries[0]).toMatch(/from "sales_invoices".* for update$/)
  })

  test('purchase bill lockById selects the header FOR UPDATE', async () => {
    const { database, queries } = recordingDatabase()
    await new DrizzlePurchaseBillRepository(database).lockById(
      crypto.randomUUID(),
    )
    expect(queries[0]).toMatch(/from "purchase_bills".* for update$/)
  })
})

describe('past prices of an item', () => {
  const query = { itemId: crypto.randomUUID(), limit: 5 }

  test('sales prices stay in the company and skip cancelled invoices', async () => {
    const { database, queries } = recordingDatabase()
    await new DrizzleSalesInvoiceRepository(database).listItemPrices(
      crypto.randomUUID(),
      { ...query, partyId: crypto.randomUUID() },
    )
    expect(queries[0]).toContain('"sales_invoices"."company_id" = ')
    expect(queries[0]).toContain('"sales_invoices"."customer_id" = ')
    expect(queries[0]).toContain('"sales_invoices"."status" <> ')
    expect(queries[0]).toContain(
      'order by "sales_invoices"."invoice_date" desc',
    )
  })

  test('purchase prices stay in the company', async () => {
    const { database, queries } = recordingDatabase()
    await new DrizzlePurchaseBillRepository(database).listItemPrices(
      crypto.randomUUID(),
      { ...query, exceptPartyId: crypto.randomUUID() },
    )
    expect(queries[0]).toContain('"purchase_bills"."company_id" = ')
    expect(queries[0]).toContain('"purchase_bills"."supplier_id" <> ')
  })
})

test('a later page of sales starts after the cursor in entry order', async () => {
  const { database, queries } = recordingDatabase()
  await new DrizzleSalesInvoiceRepository(database).listByCompanyId(
    crypto.randomUUID(),
    { cursor: `2026-07-12|${crypto.randomUUID()}`, limit: 50 },
  )
  expect(queries[0]).toContain(
    '("sales_invoices"."created_at", "sales_invoices"."id") < (select c.created_at, c.id from "sales_invoices" c where c.id = ',
  )
  expect(queries[0]).toContain(
    'order by "sales_invoices"."invoice_date" desc, "sales_invoices"."created_at" desc',
  )
})
