import Decimal from 'decimal.js'
import { beforeAll, describe, expect, test } from 'vitest'

import { buildProfitAndLoss } from '#/features/accounting/financial-reports.ts'
import { buildPartyStatement } from '#/features/parties/party-statement-service.ts'
import { InMemoryReportRepository } from '#/features/reports/report-sources.ts'
import {
  createReportWorld,
  seedReportWorld,
} from '#/features/reports/report-test-world.ts'

import type { ReportQuery } from '#/features/reports/report-engine.ts'

type World = Awaited<ReturnType<typeof seedReportWorld>>

let world: World
beforeAll(async () => {
  world = await seedReportWorld()
})

const run = (
  query: Omit<ReportQuery, 'companyId'>,
  from: Pick<World, 'reports' | 'companyId'> = world,
) =>
  new InMemoryReportRepository(from.reports).run({
    companyId: from.companyId,
    limit: 1000,
    ...query,
  })
const MAY = { from: '2026-05-01', to: '2026-05-31' }

/** Sales and cost of goods sold in the profit and loss account. */
async function books(from: World, period: { from?: string; to?: string }) {
  const report = await buildProfitAndLoss(
    { ledgers: from.repositories.ledgers, postings: from.repositories.posting },
    from.companyId,
    { startDate: period.from, endDate: period.to },
  )
  const amount = (rows: typeof report.incomeRows, name: string) =>
    rows.find((row) => row.name === name)?.amount ?? '0.00'
  const sales = amount(report.incomeRows, 'Sales')
  const cost = amount(report.expenseRows, 'Cost of Goods Sold')
  return {
    net: sales,
    cost,
    profit: new Decimal(sales).minus(cost).toFixed(2),
  }
}

describe('profit reports', () => {
  test.each([
    'bill-profit',
    'party-profit',
    'item-profit',
    'category-profit',
  ] as const)(
    '%s agrees with the profit and loss account for any period',
    async (report) => {
      for (const period of [
        {},
        { from: '2026-04-01', to: '2026-04-30' },
        MAY,
        { from: '2026-05-13', to: '2026-05-20' },
      ]) {
        const { totals } = await run({ report, ...period })
        expect(totals).toMatchObject(await books(world, period))
      }
      expect((await books(world, MAY)).profit).not.toBe('0.00')
    },
  )

  test('uses what the goods cost, not the purchase rate on the item', async () => {
    const small = await createReportWorld()
    await small.party('Asha', 'customer')
    await small.party('Mill', 'supplier')
    await small.item('Phone')
    await small.buy('2026-04-01', 'Mill', 'B-1', [
      { item: 'Phone', quantity: '1', rate: '100' },
    ])
    await small.buy('2026-04-02', 'Mill', 'B-2', [
      { item: 'Phone', quantity: '1', rate: '200' },
    ])
    const sale = await small.sell('2026-04-03', 'Asha', 'INV-1', [
      { item: 'Phone', quantity: '2', rate: '250' },
    ])
    expect((await run({ report: 'bill-profit' }, small)).rows).toMatchObject([
      {
        number: 'INV-1',
        net: '500.00',
        cost: '300.00',
        profit: '200.00',
        margin: '40.00',
      },
    ])

    await small.returnSale('2026-05-01', sale.id, [
      { item: 'Phone', quantity: '1', rate: '250' },
    ])
    expect((await run({ report: 'item-profit' }, small)).rows).toMatchObject([
      {
        itemName: 'Phone',
        sold: '2',
        returned: '1',
        net: '250.00',
        cost: '150.00',
        profit: '100.00',
      },
    ])
    expect((await run({ report: 'bill-profit' }, small)).rows).toMatchObject([
      {
        kind: 'sale_return',
        net: '-250.00',
        cost: '-150.00',
        profit: '-100.00',
      },
      { kind: 'sale' },
    ])
  })
})

describe('registers', () => {
  test('sale register nets off returns and leaves out cancelled bills', async () => {
    const result = await run({ report: 'sale-register', ...MAY })
    expect(result.rows.map((row) => [row.number, row.kind])).toEqual([
      ['INV-13', 'sale'],
      ['CN-0002', 'sale_return'],
      ['CN-0001', 'sale_return'],
      ['INV-12', 'sale'],
      ['INV-10', 'sale'],
    ])
    expect(result.totals.net).toBe((await books(world, MAY)).net)
  })

  test('pages, sorts numbers in counting order and searches', async () => {
    const query = {
      report: 'sale-register',
      sort: 'number',
      dir: 'asc',
      kind: 'sale',
    } as const
    const all = await run(query)
    expect(all.rows.map((row) => row.number)).toEqual([
      'INV-9',
      'INV-10',
      'INV-12',
      'INV-13',
    ])
    const page = await run({ ...query, limit: 1, offset: 1 })
    expect(page.rows.map((row) => row.number)).toEqual(['INV-10'])
    expect(page).toMatchObject({ rowCount: 4, totals: all.totals })
    const found = await run({ report: 'sale-register', search: ' BHARAT ' })
    expect(found.rows.map((row) => row.number)).toEqual(['INV-10'])
  })

  test('all transactions holds every live entry once', async () => {
    const { rows } = await run({ report: 'all-transactions' })
    expect(new Set(rows.map((row) => row.id)).size).toBe(rows.length)
    expect(
      rows.some((row) => ['INV-11', 'B-11'].includes(row.number ?? '')),
    ).toBe(false)
    expect(rows.filter((row) => row.kind === 'expense')).toHaveLength(2)
    expect(rows.filter((row) => row.kind === 'transfer')).toHaveLength(1)
  })
})

describe('cash flow', () => {
  const cashBalance = async (accountIds: Array<string>, to: string) =>
    (await world.repositories.posting.listByCompanyId(world.companyId))
      .filter((entry) => entry.entryDate <= to)
      .flatMap((entry) => entry.lines)
      .filter((line) => accountIds.includes(line.ledgerAccountId))
      .reduce(
        (sum, line) => sum.plus(line.debit).minus(line.credit),
        new Decimal(0),
      )
      .toFixed(2)

  test('opening plus in less out is the money in the books', async () => {
    const cash = world.account('cash')
    for (const accountId of [undefined, cash, world.bankAccountId]) {
      const report = await run({ report: 'cash-flow', accountId, ...MAY })
      const accounts = accountId
        ? [accountId]
        : [cash, world.account('bank'), world.bankAccountId]
      expect(report.opening).toBe(await cashBalance(accounts, '2026-04-30'))
      expect(
        new Decimal(report.opening ?? 0)
          .plus(report.totals.moneyIn ?? 0)
          .minus(report.totals.moneyOut ?? 0)
          .toFixed(2),
      ).toBe(await cashBalance(accounts, '2026-05-31'))
    }
  })

  test('leaves out cancelled entries, and transfers unless one account is chosen', async () => {
    const all = await run({ report: 'cash-flow', ...MAY })
    expect(all.rows.filter((row) => row.partyName?.includes('ancel'))).toEqual(
      [],
    )
    expect(all.rows.some((row) => row.kind === 'transfer')).toBe(false)
    // The cheque counts on the day the bank cleared it, once.
    expect(
      all.rows.filter(
        (row) => row.partyName === 'Bharat Traders' && row.kind === 'receipt',
      ),
    ).toMatchObject([{ date: '2026-05-21', moneyIn: '80.00' }])
    const bank = await run({
      report: 'cash-flow',
      accountId: world.bankAccountId,
      ...MAY,
    })
    expect(bank.rows.filter((row) => row.kind === 'transfer')).toMatchObject([
      { moneyIn: '60.00', partyName: 'Cash to Shop bank' },
    ])
  })
})

describe('payments by mode', () => {
  test('counts money taken with a bill once, under how it was paid', async () => {
    const { rows } = await run({
      report: 'payment-modes',
      from: '2026-05-25',
      to: '2026-05-25',
    })
    expect(rows).toMatchObject([
      { mode: 'upi', entries: '1', moneyIn: '40.00', moneyOut: '0.00' },
      { mode: 'cash', entries: '1', moneyIn: '20.00', moneyOut: '0.00' },
    ])
    const register = await run({ report: 'sale-register', search: 'inv-13' })
    expect(register.rows).toMatchObject([
      { paidBy: 'UPI + Cash', total: '70.80', balance: '10.80' },
    ])
  })
})

describe('parties', () => {
  test('all parties balance matches each party statement', async () => {
    const { rows } = await run({ report: 'party-balances' })
    expect(rows).toHaveLength(3)
    for (const row of rows) {
      const statement = await buildPartyStatement(
        {
          ...world.reports,
          parties: world.repositories.parties,
          openingBalances: world.repositories.openingBalances,
        },
        {
          companyId: world.companyId,
          partyId: row.id ?? '',
          from: '2026-04-01',
          to: '2026-12-31',
        },
      )
      const { amount, side } = statement.closingBalance
      expect([
        row.partyName,
        side === 'Dr' ? row.receivable : row.payable,
      ]).toEqual([row.partyName, amount])
    }
  })

  test('party balances add up to the receivable and payable ledgers', async () => {
    const { totals } = await run({ report: 'party-balances' })
    const sums = await world.repositories.posting.sumByAccount(world.companyId)
    const net = ['customer_receivable', 'supplier_payable']
      .map((key) => sums.get(world.account(key)))
      .reduce(
        (sum, row) => sum.plus(row?.debit ?? 0).minus(row?.credit ?? 0),
        new Decimal(0),
      )
    expect(
      new Decimal(totals.receivable ?? 0).minus(totals.payable ?? 0).toFixed(2),
    ).toBe(net.toFixed(2))
  })

  test('party report by item and item report by party narrow the same lines', async () => {
    const byItem = await run({
      report: 'party-by-item',
      itemId: world.itemId('Phone'),
    })
    expect(
      byItem.rows.find((row) => row.partyName === 'Asha Stores'),
    ).toMatchObject({ saleQuantity: '3' })
    const byParty = await run({
      report: 'item-by-party',
      partyId: world.partyId('Asha Stores'),
    })
    expect(byParty.rows.find((row) => row.itemName === 'Cover')).toMatchObject({
      saleQuantity: '7',
      purchaseQuantity: '0',
    })
    expect(
      byParty.rows.some((row) => row.itemName?.startsWith('Charges')),
    ).toBe(false)
  })

  test('discount report counts line and bill discounts', async () => {
    const { rows } = await run({ report: 'discount-report' })
    expect(rows).toMatchObject([
      {
        partyName: 'Asha Stores',
        saleDiscount: '67.50',
        purchaseDiscount: '0.00',
      },
      {
        partyName: 'Textile Mills',
        saleDiscount: '0.00',
        purchaseDiscount: '55.00',
      },
    ])
  })
})

describe('items and GST', () => {
  test('stock value matches the stock ledger, and low stock uses the minimum', async () => {
    const { totals } = await run({ report: 'stock-summary' })
    const sums = await world.repositories.posting.sumByAccount(world.companyId)
    const stock = sums.get(world.account('stock_in_hand'))
    expect(totals.value).toBe(
      new Decimal(stock?.debit ?? 0).minus(stock?.credit ?? 0).toFixed(2),
    )
    expect((await run({ report: 'low-stock' })).rows).toMatchObject([
      { itemName: 'Phone', quantity: '13', reorderLevel: '20', shortBy: '7' },
    ])
    expect(
      (await run({ report: 'stock-by-category' })).rows.map((row) => [
        row.category,
        row.items,
      ]),
    ).toEqual([
      ['Mobiles', '1'],
      ['No category', '1'],
    ])
  })

  test('item detail runs to the stock in hand', async () => {
    const { rows } = await run({
      report: 'item-detail',
      itemId: world.itemId('Phone'),
      sort: 'date',
      dir: 'asc',
    })
    expect(rows.at(-1)?.closing).toBe('13')
    expect(rows.map((row) => row.number)).not.toContain('INV-11')
    expect(rows.map((row) => row.number)).not.toContain('MFG-0001')
    expect((await run({ report: 'item-detail' })).rows).toEqual([])
  })

  test('GST by rate adds up to the GST ledgers', async () => {
    const { rows, totals } = await run({ report: 'gst-rate' })
    expect(rows.map((row) => row.gstRate)).toEqual(['12.00', '18.00'])
    const sums = await world.repositories.posting.sumByAccount(world.companyId)
    const net = (key: string) => {
      const row = sums.get(world.account(key))
      return new Decimal(row?.debit ?? 0)
        .minus(row?.credit ?? 0)
        .abs()
        .toFixed(2)
    }
    expect(totals.saleGst).toBe(net('output_gst'))
    expect(totals.purchaseGst).toBe(net('input_gst'))
  })
})
