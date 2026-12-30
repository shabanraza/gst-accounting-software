import { drizzle } from 'drizzle-orm/pg-proxy'
import { describe, expect, it } from 'vitest'

import * as schema from '#/db/schema.ts'
import {
  DrizzlePurchaseBillRepository,
  InMemoryPurchaseBillRepository,
} from '#/features/purchases/purchase-bill-store.ts'
import { InMemoryCreditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import {
  DrizzleSalesInvoiceRepository,
  InMemorySalesInvoiceRepository,
} from '#/features/sales/sales-invoice-store.ts'

import type { PurchaseBillRecord } from '#/features/purchases/purchase-bill-service.ts'
import type { CreditDebitNoteRecord } from '#/features/returns/credit-debit-note-service.ts'
import type { SalesInvoiceRecord } from '#/features/sales/sales-invoice-service.ts'

const companyId = 'company-1'
const asOf = '2026-12-30'

function invoice(overrides: Partial<SalesInvoiceRecord>) {
  return {
    id: crypto.randomUUID(),
    companyId,
    customerId: 'asha',
    invoiceNumber: 'INV-1',
    partyNameSnapshot: 'Asha Stores',
    invoiceDate: '2026-12-01',
    dueDate: '2026-12-01',
    paymentStatus: 'Pending',
    status: 'posted',
    totalAmount: '100.00',
    outstandingAmount: '100.00',
    lines: [],
    ...overrides,
  } as SalesInvoiceRecord
}

async function salesOf(
  rows: Array<Partial<SalesInvoiceRecord>>,
  notes: Array<Partial<CreditDebitNoteRecord>> = [],
) {
  const noteStore = new InMemoryCreditDebitNoteRepository()
  for (const note of notes) {
    await noteStore.create({ companyId, ...note } as CreditDebitNoteRecord)
  }
  const store = new InMemorySalesInvoiceRepository(noteStore)
  for (const row of rows) await store.create(invoice(row))
  return store
}

describe('sales list summary', () => {
  it('splits what is due into overdue, today and the next 30 days', async () => {
    const store = await salesOf([
      { dueDate: '2026-12-29', outstandingAmount: '40.10' },
      { dueDate: asOf, outstandingAmount: '20.20' },
      { dueDate: '2026-12-31', outstandingAmount: '10.00' },
      { dueDate: '2027-01-29', outstandingAmount: '5.00' },
      { dueDate: '2027-01-30', outstandingAmount: '1.00' },
      { dueDate: '2026-01-01', outstandingAmount: '0.00' },
    ])

    expect(await store.summarizeByCompanyId(companyId, { asOf })).toEqual({
      count: 6,
      totalAmount: '600.00',
      settledAmount: '523.70',
      returnedAmount: '0.00',
      outstandingAmount: '76.30',
      overdueAmount: '40.10',
      dueTodayAmount: '20.20',
      dueSoonAmount: '15.00',
    })
  })

  it('leaves out cancelled invoices and other companies', async () => {
    const store = await salesOf([
      {},
      { status: 'cancelled' },
      { companyId: 'company-2' },
    ])
    const summary = await store.summarizeByCompanyId(companyId, { asOf })
    expect(summary).toMatchObject({ count: 1, totalAmount: '100.00' })
  })

  it('does not count goods returned as money received', async () => {
    const store = await salesOf(
      [{ id: 'inv-1', outstandingAmount: '25.00' }],
      [
        { referenceDocumentId: 'inv-1', totalAmount: '30.00' },
        { referenceDocumentId: 'other', totalAmount: '99.00' },
      ],
    )
    expect(
      await store.summarizeByCompanyId(companyId, { asOf }),
    ).toMatchObject({
      returnedAmount: '30.00',
      settledAmount: '45.00',
      outstandingAmount: '25.00',
    })
  })

  it('covers the whole filter, not one page of it', async () => {
    const store = await salesOf([
      { invoiceDate: '2026-12-05' },
      { invoiceDate: '2026-12-06' },
      { invoiceDate: '2026-12-07', customerId: 'ravi' },
      { invoiceDate: '2026-11-30' },
    ])
    expect(
      await store.summarizeByCompanyId(companyId, {
        asOf,
        startDate: '2026-12-01',
        endDate: '2026-12-31',
        partyId: 'asha',
        limit: 1,
        cursor: '2026-12-06|x',
      }),
    ).toMatchObject({ count: 2, totalAmount: '200.00' })
  })

  it('lists only live invoices with money due before a date', async () => {
    const store = await salesOf([
      { invoiceNumber: 'LATE', dueDate: '2026-12-29' },
      { invoiceNumber: 'TODAY', dueDate: asOf },
      { invoiceNumber: 'PAID', dueDate: '2026-12-01', outstandingAmount: '0' },
      { invoiceNumber: 'VOID', dueDate: '2026-12-01', status: 'cancelled' },
    ])
    const rows = await store.listByCompanyId(companyId, { dueBefore: asOf })
    expect(rows.map((row) => row.invoiceNumber)).toEqual(['LATE'])
  })

  it('leaves cancelled invoices out of a payment status filter', async () => {
    const store = await salesOf([
      { invoiceNumber: 'LIVE' },
      { invoiceNumber: 'VOID', status: 'cancelled' },
    ])
    const rows = await store.listByCompanyId(companyId, {
      paymentStatus: 'Pending',
    })
    expect(rows.map((row) => row.invoiceNumber)).toEqual(['LIVE'])
    expect(await store.listByCompanyId(companyId)).toHaveLength(2)
  })
})

describe('purchase list summary', () => {
  it('totals live bills', async () => {
    const store = new InMemoryPurchaseBillRepository(
      new InMemoryCreditDebitNoteRepository(),
    )
    const bill = {
      companyId,
      supplierId: 'demo',
      supplierBillNumber: 'B-1',
      partyNameSnapshot: 'Demo Supplier',
      billDate: '2026-12-01',
      dueDate: '2026-12-01',
      paymentStatus: 'Part paid',
      status: 'posted',
      totalAmount: '0.10',
      outstandingAmount: '0.00',
      lines: [],
    } as unknown as PurchaseBillRecord
    await store.create({ ...bill, id: 'a' })
    await store.create({ ...bill, id: 'b', totalAmount: '0.20' })
    await store.create({ ...bill, id: 'c', status: 'cancelled' })
    expect(
      await store.summarizeByCompanyId(companyId, { asOf }),
    ).toMatchObject({ count: 2, totalAmount: '0.30', settledAmount: '0.30' })
  })
})

describe('summary queries', () => {
  it('stay in the company, skip cancelled documents and ignore paging', async () => {
    const queries: Array<string> = []
    const database = drizzle(
      async (query) => {
        queries.push(query)
        return { rows: [] }
      },
      { schema },
    )
    const options = { asOf, limit: 5, cursor: '2026-12-06|x', search: 'asha' }
    await new DrizzleSalesInvoiceRepository(database).summarizeByCompanyId(
      companyId,
      options,
    )
    await new DrizzlePurchaseBillRepository(database).summarizeByCompanyId(
      companyId,
      options,
    )
    expect(queries[0]).toContain('"sales_invoices"."company_id" = ')
    expect(queries[0]).toContain('"sales_invoices"."status" <> ')
    expect(queries[0]).toContain('"credit_debit_notes"."company_id" = ')
    expect(queries[1]).toContain('"purchase_bills"."company_id" = ')
    expect(queries[1]).toContain('"purchase_bills"."status" <> ')
    for (const query of queries) {
      expect(query).toContain(' ilike ')
      expect(query).not.toContain('limit')
      expect(query).not.toContain('order by')
    }
  })
})
