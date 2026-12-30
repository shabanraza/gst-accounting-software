import { sql } from 'drizzle-orm'
import { drizzle } from 'drizzle-orm/node-postgres'
import { Client } from 'pg'
import { afterAll, beforeAll, describe, expect, test } from 'vitest'

import * as schema from '#/db/schema.ts'
import { buildProfitAndLoss } from '#/features/accounting/financial-reports.ts'
import { DrizzleLedgerAccountRepository } from '#/features/accounting/ledger-account-store.ts'
import { DrizzleLedgerPostingRepository } from '#/features/accounting/ledger-posting-store.ts'
import { DrizzleCashBankRepository } from '#/features/banking/cash-bank-store.ts'
import { DrizzleExpenseRepository } from '#/features/expenses/expense-store.ts'
import {
  DrizzleItemRepository,
  DrizzleStockStore,
} from '#/features/inventory/inventory-store.ts'
import { DrizzlePartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-store.ts'
import { DrizzlePartyRepository } from '#/features/parties/party-store.ts'
import { DrizzlePaymentVoucherRepository } from '#/features/payments/payment-voucher-store.ts'
import { DrizzlePurchaseBillRepository } from '#/features/purchases/purchase-bill-store.ts'
import { DrizzlePurchaseOrderRepository } from '#/features/purchases/purchase-order-store.ts'
import { InMemoryReportRepository } from '#/features/reports/report-sources.ts'
import { REPORT_IDS, reportSpec } from '#/features/reports/report-specs.ts'
import { DrizzleReportRepository } from '#/features/reports/report-sql.ts'
import { seedReportWorld } from '#/features/reports/report-test-world.ts'
import { DrizzleCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import { DrizzleSalesDocumentRepository } from '#/features/sales-documents/sales-document-store.ts'
import { DrizzleSalesInvoiceRepository } from '#/features/sales/sales-invoice-store.ts'

import type { AppDatabase } from '#/db/client.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type { ReportQuery } from '#/features/reports/report-engine.ts'

/**
 * Checks the SQL reports against the in-memory ones on a throwaway local
 * Postgres that already has the app schema. Skipped without the variable, and
 * refused for anything that is not this machine.
 */
const url = process.env.REPORTS_TEST_DATABASE_URL

type World = Awaited<ReturnType<typeof seedReportWorld>>

async function copyToPostgres(world: World, database: AppDatabase) {
  const { companyId, repositories } = world
  // Only the reports are under test, so parent rows such as users are left out.
  await database.execute(sql`set session_replication_role = replica`)
  const ledgers = await repositories.ledgers.listByCompanyId(companyId)
  await new DrizzleLedgerAccountRepository(database).createMany(ledgers)
  const parties = new DrizzlePartyRepository(database)
  for (const row of await repositories.parties.listByCompanyId(companyId)) {
    await parties.create(row)
    const opening = await repositories.openingBalances.findByPartyId(
      companyId,
      row.id,
    )
    if (opening) {
      await new DrizzlePartyOpeningBalanceRepository(database).save(opening)
    }
  }
  const items = new DrizzleItemRepository(database)
  const stock = new DrizzleStockStore(database)
  for (const row of await repositories.items.listByCompanyId(companyId)) {
    await items.create(row)
    await database.insert(schema.stockBalances).values({
      companyId,
      itemId: row.id,
      quantity: await repositories.stock.getBalance(companyId, row.id),
      value: await repositories.stock.getValue(companyId, row.id),
    })
  }
  await stock.createMovements(
    await repositories.stock.listByCompanyId(companyId),
  )
  const posting = new DrizzleLedgerPostingRepository(database)
  for (const row of await repositories.posting.listByCompanyId(companyId)) {
    await posting.createEntry(row)
  }
  const invoices = new DrizzleSalesInvoiceRepository(database)
  for (const row of await repositories.invoices.listByCompanyId(companyId)) {
    await invoices.create(row)
    await invoices.save(row)
  }
  const bills = new DrizzlePurchaseBillRepository(database)
  for (const row of await repositories.bills.listByCompanyId(companyId, {
    includeCancelled: true,
  })) {
    await bills.create(row)
    await bills.save(row)
  }
  const notes = new DrizzleCreditDebitNoteRepository(database)
  for (const row of await repositories.notes.listByCompanyId(companyId)) {
    await notes.create(row)
  }
  const vouchers = new DrizzlePaymentVoucherRepository(database)
  for (const row of await repositories.paymentVouchers.listByCompanyId(
    companyId,
  )) {
    await vouchers.create(row)
    await vouchers.save(row)
  }
  const expenses = new DrizzleExpenseRepository(database)
  for (const row of await repositories.expenses.listByCompanyId(companyId, {
    includeCancelled: true,
  })) {
    await expenses.create(row)
    if (row.status === 'cancelled' && row.cancelLedgerEntryId) {
      await expenses.markCancelled(row)
    }
  }
  const cashBank = new DrizzleCashBankRepository(database)
  for (const row of await repositories.cashBank.listEntries(companyId)) {
    await cashBank.saveEntry(row)
  }
  const documents = new DrizzleSalesDocumentRepository(database)
  for (const row of await world.salesDocuments.listByCompanyId(companyId)) {
    await documents.create(row)
  }
  const orders = new DrizzlePurchaseOrderRepository(database)
  for (const row of await world.purchaseOrders.listByCompanyId(companyId)) {
    await orders.create(row)
  }
}

describe.skipIf(!url)('SQL reports', () => {
  const client = new Client({ connectionString: url })
  let worlds: Array<World>
  let database: AppDatabase

  beforeAll(async () => {
    if (!['127.0.0.1', 'localhost'].includes(new URL(url ?? '').hostname)) {
      throw new Error('SQL report tests only run on a local database')
    }
    await client.connect()
    database = drizzle({ client, schema })
    worlds = [await seedReportWorld(), await seedReportWorld()]
    for (const world of worlds) await copyToPostgres(world, database)
  })
  afterAll(() => client.end())

  test('ledger totals for a period match the in-memory ones', async () => {
    for (const { companyId, repositories } of worlds) {
      for (const period of [
        {},
        { endDate: '2026-04-30' },
        { startDate: '2026-05-01', endDate: '2026-05-31' },
        { startDate: '2030-01-01' },
      ]) {
        const profit = (postings: LedgerPostingRepository) =>
          buildProfitAndLoss(
            { ledgers: repositories.ledgers, postings },
            companyId,
            period,
          )
        expect(
          await profit(new DrizzleLedgerPostingRepository(database)),
        ).toEqual(await profit(repositories.posting))
      }
    }
  })

  test.each(REPORT_IDS)('%s gives the in-memory answer', async (report) => {
    const spec = reportSpec(report)
    for (const world of worlds) {
      const queries: Array<Omit<ReportQuery, 'companyId' | 'report'>> = [
        {},
        { from: '2026-05-01', to: '2026-05-31' },
        { to: '2026-04-30' },
        { search: ' as' },
        { search: "%_'" },
        { limit: 2, offset: 1 },
        { partyId: world.partyId('Asha Stores') },
        { itemId: world.itemId('Phone') },
        { itemId: world.itemId('Cover'), from: '2026-05-01' },
        { category: 'Mobiles' },
        { accountId: world.account('cash') },
        { accountId: world.bankAccountId, from: '2026-05-01' },
        ...(spec.kinds ?? []).map((kind) => ({ kind })),
        ...spec.columns.flatMap(({ id }) =>
          (['asc', 'desc'] as const).map((dir) => ({
            sort: id,
            dir,
            itemId:
              spec.requires === 'item' ? world.itemId('Phone') : undefined,
          })),
        ),
      ]
      const memory = new InMemoryReportRepository(world.reports)
      const postgres = new DrizzleReportRepository(database)
      let shown = 0
      for (const query of queries) {
        const full = { companyId: world.companyId, report, ...query }
        const expected = await memory.run(full)
        const actual = await postgres.run(full)
        shown += expected.rows.length
        const visible = ({ rows, ...rest }: typeof expected) => ({
          ...rest,
          rows: rows.map((row) =>
            Object.fromEntries(
              ['id', ...spec.columns.map((column) => column.id)].map((id) => [
                id,
                row[id] ?? null,
              ]),
            ),
          ),
        })
        expect(visible(actual), JSON.stringify(query)).toEqual(
          visible(expected),
        )
      }
      expect(shown).toBeGreaterThan(0)
    }
  })
})
