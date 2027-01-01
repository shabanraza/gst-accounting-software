import { and, desc, eq, gte, inArray, lte, ne, sql } from 'drizzle-orm'
import type { SQL } from 'drizzle-orm'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'
import {
  applyInMemoryListFilters,
  documentSearchCondition,
  keysetBeforeCursorCondition,
  parseListCursor,
  resolveListLimit,
} from '#/lib/list-query.ts'
import type { ListQueryOptions } from '#/lib/list-query.ts'

import {
  summarizeVouchers,
  summarizeVoucherTable,
} from '#/features/documents/voucher-list-summary.ts'
import type { VoucherSummaryOptions } from '#/features/documents/voucher-list-summary.ts'
import { creditDebitNoteRepository } from '#/features/returns/credit-debit-note-store.ts'
import type { CreditDebitNoteRepository } from '#/features/returns/credit-debit-note-service.ts'
import { collectItemPrices } from '#/features/accounting/item-price-history.ts'
import type {
  ItemPriceQuery,
  ItemPriceRecord,
} from '#/features/accounting/item-price-history.ts'
import type { AppDatabase } from '#/db/client.ts'
import type { TaxMode } from '#/features/accounting/voucher-math.ts'
import type {
  PaymentMode,
  PaymentStatus,
  SalesInvoiceRecord,
  SalesInvoiceRepository,
  SalesInvoiceStatus,
} from '#/features/sales/sales-invoice-service.ts'

export class InMemorySalesInvoiceRepository implements SalesInvoiceRepository {
  private readonly invoices: Array<SalesInvoiceRecord> = []

  constructor(
    private readonly notes: CreditDebitNoteRepository = creditDebitNoteRepository,
  ) {}

  async create(invoice: SalesInvoiceRecord) {
    this.invoices.push(invoice)
    return invoice
  }

  async findById(id: string) {
    return this.invoices.find((invoice) => invoice.id === id) ?? null
  }

  async findByNumber(companyId: string, invoiceNumber: string) {
    return (
      this.invoices.find(
        (invoice) =>
          invoice.companyId === companyId &&
          invoice.invoiceNumber === invoiceNumber,
      ) ?? null
    )
  }

  async lockById(id: string) {
    return this.findById(id)
  }

  async save(invoice: SalesInvoiceRecord) {
    const index = this.invoices.findIndex((item) => item.id === invoice.id)
    if (index >= 0) {
      this.invoices[index] = invoice
    }
    return invoice
  }

  async listItemPrices(companyId: string, query: ItemPriceQuery) {
    return collectItemPrices(
      this.invoices
        .filter(
          (invoice) =>
            invoice.companyId === companyId && invoice.status !== 'cancelled',
        )
        .map((invoice) => ({
          ...invoice,
          number: invoice.invoiceNumber,
          date: invoice.invoiceDate,
          partyId: invoice.customerId,
          partyName: invoice.partyNameSnapshot,
        })),
      query,
    )
  }

  async listByCompanyId(companyId: string, options?: ListQueryOptions) {
    return applyInMemoryListFilters(
      this.invoices.filter(
        (invoice) =>
          invoice.companyId === companyId &&
          (invoice.status !== 'cancelled' ||
            !(options?.paymentStatus || options?.dueBefore)) &&
          (!options?.dueBefore ||
            (Number(invoice.outstandingAmount) > 0 &&
              invoice.dueDate < options.dueBefore)),
      ),
      options,
      (invoice) => invoice.invoiceDate,
      (invoice) => invoice.customerId,
      (invoice) => `${invoice.invoiceNumber} ${invoice.partyNameSnapshot}`,
      (invoice) => invoice.paymentStatus,
    ).map((invoice) =>
      options?.includeLines === false ? { ...invoice, lines: [] } : invoice,
    )
  }

  async summarizeByCompanyId(
    companyId: string,
    options: VoucherSummaryOptions,
  ) {
    const rows = await this.listByCompanyId(companyId, {
      ...options,
      cursor: undefined,
      limit: undefined,
    })
    return summarizeVouchers(
      rows.filter((row) => row.status !== 'cancelled'),
      this.notes,
      companyId,
      options.asOf,
    )
  }

  async listSalespersons(companyId: string) {
    return [
      ...new Set(
        this.invoices
          .filter((invoice) => invoice.companyId === companyId)
          .map((invoice) => invoice.salesperson ?? '')
          .filter(Boolean),
      ),
    ].sort((a, b) => a.localeCompare(b))
  }

  async listByIds(companyId: string, ids: Array<string>) {
    const wanted = new Set(ids)
    return this.invoices.filter(
      (invoice) => invoice.companyId === companyId && wanted.has(invoice.id),
    )
  }

  async sumOutstandingByCustomer(companyId: string, customerId: string) {
    const total = this.invoices
      .filter(
        (invoice) =>
          invoice.companyId === companyId &&
          invoice.customerId === customerId &&
          invoice.status !== 'cancelled' &&
          invoice.paymentMode === 'credit',
      )
      .reduce((sum, invoice) => sum + Number(invoice.outstandingAmount), 0)
    return total.toFixed(2)
  }
}

type SalesInvoiceRow = typeof schema.salesInvoices.$inferSelect
type SalesInvoiceLineRow = typeof schema.salesInvoiceLines.$inferSelect

function mapRowsToSalesInvoiceRecord(
  invoice: SalesInvoiceRow,
  lines: Array<SalesInvoiceLineRow>,
): SalesInvoiceRecord {
  return {
    id: invoice.id,
    companyId: invoice.companyId,
    customerId: invoice.customerId,
    invoiceNumber: invoice.invoiceNumber,
    invoiceDate: invoice.invoiceDate,
    placeOfSupply: invoice.placeOfSupply || '',
    reverseCharge: invoice.reverseCharge,
    paymentMode: invoice.paymentMode as PaymentMode,
    paymentStatus: invoice.paymentStatus as PaymentStatus,
    payments: invoice.payments,
    taxMode: invoice.taxMode as TaxMode,
    narration: invoice.narration || '',
    freight: invoice.freight || '0.00',
    packing: invoice.packing || '0.00',
    roundOff: invoice.roundOff || '0.00',
    billDiscount: invoice.billDiscount || '0.00',
    godownName: invoice.godownName ?? null,
    dueDate: invoice.dueDate || invoice.invoiceDate,
    poReference: invoice.poReference || '',
    transportMode: invoice.transportMode || '',
    vehicleNo: invoice.vehicleNo || '',
    lrNumber: invoice.lrNumber || '',
    challanRef: invoice.challanRef || '',
    terms: invoice.terms,
    salesperson: invoice.salesperson,
    tcsRate: invoice.tcsRate,
    tcsAmount: invoice.tcsAmount,
    status: invoice.status as SalesInvoiceStatus,
    partyNameSnapshot: invoice.partyNameSnapshot || '',
    partyGstinSnapshot: invoice.partyGstinSnapshot ?? null,
    partyPanSnapshot: invoice.partyPanSnapshot || '',
    partyBillingAddressSnapshot: invoice.partyBillingAddressSnapshot || '',
    partyShippingAddressSnapshot: invoice.partyShippingAddressSnapshot || '',
    partyStateCodeSnapshot: invoice.partyStateCodeSnapshot || '',
    partyPhoneSnapshot: invoice.partyPhoneSnapshot || '',
    partyEmailSnapshot: invoice.partyEmailSnapshot || '',
    taxableAmount: invoice.taxableAmount,
    totalGstAmount: invoice.totalGstAmount,
    totalAmount: invoice.totalAmount,
    outstandingAmount: invoice.outstandingAmount,
    ledgerEntryId: invoice.ledgerEntryId,
    createdAt: invoice.createdAt,
    lines: lines.map((line) => ({
      id: line.id,
      itemId: line.itemId,
      description: line.description,
      quantity: line.quantity,
      unit: line.unit,
      unitFactor: line.unitFactor,
      batchNo: line.batchNo,
      expiryDate: line.expiryDate,
      rate: line.rate,
      gstRate: line.gstRate,
      discountPercent: line.discountPercent || '0.00',
      discountAmount: line.discountAmount || '0.00',
      taxableAmount: line.taxableAmount,
      gstAmount: line.gstAmount,
      lineTotal: line.lineTotal,
      imeis: line.imeis,
      note: line.note,
      freeQuantity: line.freeQuantity,
      godownName: line.godownName ?? null,
    })),
  }
}

export class DrizzleSalesInvoiceRepository implements SalesInvoiceRepository {
  constructor(private readonly database: AppDatabase) {}

  async create(invoice: SalesInvoiceRecord) {
    const [createdInvoice] = await this.database
      .insert(schema.salesInvoices)
      .values({
        id: invoice.id,
        companyId: invoice.companyId,
        customerId: invoice.customerId,
        invoiceNumber: invoice.invoiceNumber,
        invoiceDate: invoice.invoiceDate,
        placeOfSupply: invoice.placeOfSupply,
        reverseCharge: invoice.reverseCharge,
        paymentMode: invoice.paymentMode,
        paymentStatus: invoice.paymentStatus,
        payments: invoice.payments ?? null,
        taxMode: invoice.taxMode,
        narration: invoice.narration,
        freight: invoice.freight,
        packing: invoice.packing,
        roundOff: invoice.roundOff,
        billDiscount: invoice.billDiscount,
        godownName: invoice.godownName,
        dueDate: invoice.dueDate,
        poReference: invoice.poReference,
        transportMode: invoice.transportMode,
        vehicleNo: invoice.vehicleNo,
        lrNumber: invoice.lrNumber,
        challanRef: invoice.challanRef,
        terms: invoice.terms ?? '',
        salesperson: invoice.salesperson ?? '',
        tcsRate: invoice.tcsRate ?? '0',
        tcsAmount: invoice.tcsAmount ?? '0.00',
        status: invoice.status,
        partyNameSnapshot: invoice.partyNameSnapshot,
        partyGstinSnapshot: invoice.partyGstinSnapshot,
        partyPanSnapshot: invoice.partyPanSnapshot,
        partyBillingAddressSnapshot: invoice.partyBillingAddressSnapshot,
        partyShippingAddressSnapshot: invoice.partyShippingAddressSnapshot,
        partyStateCodeSnapshot: invoice.partyStateCodeSnapshot,
        partyPhoneSnapshot: invoice.partyPhoneSnapshot,
        partyEmailSnapshot: invoice.partyEmailSnapshot,
        taxableAmount: invoice.taxableAmount,
        totalGstAmount: invoice.totalGstAmount,
        totalAmount: invoice.totalAmount,
        outstandingAmount: invoice.outstandingAmount,
        ledgerEntryId: invoice.ledgerEntryId,
        createdAt: invoice.createdAt,
      })
      .returning()

    const createdLines = await this.database
      .insert(schema.salesInvoiceLines)
      .values(
        invoice.lines.map((line) => ({
          id: line.id,
          salesInvoiceId: invoice.id,
          itemId: line.itemId,
          description: line.description,
          quantity: line.quantity,
          unit: line.unit,
          unitFactor: line.unitFactor ?? '1',
          batchNo: line.batchNo ?? '',
          expiryDate: line.expiryDate ?? '',
          rate: line.rate,
          gstRate: line.gstRate,
          discountPercent: line.discountPercent,
          discountAmount: line.discountAmount,
          godownName: line.godownName,
          taxableAmount: line.taxableAmount,
          gstAmount: line.gstAmount,
          lineTotal: line.lineTotal,
          imeis: line.imeis ?? null,
          note: line.note ?? '',
          freeQuantity: line.freeQuantity ?? '0',
        })),
      )
      .returning()

    return mapRowsToSalesInvoiceRecord(createdInvoice, createdLines)
  }

  async findById(id: string) {
    return this.load(id, false)
  }

  async findByNumber(companyId: string, invoiceNumber: string) {
    const rows = await this.database
      .select({ id: schema.salesInvoices.id })
      .from(schema.salesInvoices)
      .where(
        and(
          eq(schema.salesInvoices.companyId, companyId),
          eq(schema.salesInvoices.invoiceNumber, invoiceNumber),
        ),
      )
      .limit(1)
    return rows.length > 0 ? this.load(rows[0].id, false) : null
  }

  /** Like findById, but row-locks the invoice until the transaction ends. */
  async lockById(id: string) {
    return this.load(id, true)
  }

  private async load(id: string, lock: boolean) {
    const query = this.database
      .select()
      .from(schema.salesInvoices)
      .where(eq(schema.salesInvoices.id, id))
      .limit(1)
    const invoices = await (lock ? query.for('update') : query)

    if (invoices.length === 0) {
      return null
    }

    const lines = await this.database
      .select()
      .from(schema.salesInvoiceLines)
      .where(eq(schema.salesInvoiceLines.salesInvoiceId, invoices[0].id))

    return mapRowsToSalesInvoiceRecord(invoices[0], lines)
  }

  async listSalespersons(companyId: string) {
    const rows = await this.database
      .selectDistinct({ name: schema.salesInvoices.salesperson })
      .from(schema.salesInvoices)
      .where(
        and(
          eq(schema.salesInvoices.companyId, companyId),
          ne(schema.salesInvoices.salesperson, ''),
        ),
      )
    return rows.map((row) => row.name).sort((a, b) => a.localeCompare(b))
  }

  async listByIds(companyId: string, ids: Array<string>) {
    if (ids.length === 0) return []
    const invoices = await this.database
      .select()
      .from(schema.salesInvoices)
      .where(
        and(
          eq(schema.salesInvoices.companyId, companyId),
          inArray(schema.salesInvoices.id, ids),
        ),
      )
    if (invoices.length === 0) return []
    const lines = await this.database
      .select()
      .from(schema.salesInvoiceLines)
      .where(
        inArray(
          schema.salesInvoiceLines.salesInvoiceId,
          invoices.map((invoice) => invoice.id),
        ),
      )
    return invoices.map((invoice) =>
      mapRowsToSalesInvoiceRecord(
        invoice,
        lines.filter((line) => line.salesInvoiceId === invoice.id),
      ),
    )
  }

  async save(invoice: SalesInvoiceRecord) {
    await this.database
      .update(schema.salesInvoices)
      .set({
        paymentStatus: invoice.paymentStatus,
        outstandingAmount: invoice.outstandingAmount,
        status: invoice.status,
        payments: invoice.payments ?? null,
      })
      .where(eq(schema.salesInvoices.id, invoice.id))

    return invoice
  }

  async listItemPrices(
    companyId: string,
    query: ItemPriceQuery,
  ): Promise<Array<ItemPriceRecord>> {
    const rows = await this.database
      .select({
        id: schema.salesInvoiceLines.id,
        number: schema.salesInvoices.invoiceNumber,
        date: schema.salesInvoices.invoiceDate,
        partyId: schema.salesInvoices.customerId,
        partyName: schema.salesInvoices.partyNameSnapshot,
        quantity: schema.salesInvoiceLines.quantity,
        unit: schema.salesInvoiceLines.unit,
        rate: schema.salesInvoiceLines.rate,
        gstRate: schema.salesInvoiceLines.gstRate,
        discountPercent: schema.salesInvoiceLines.discountPercent,
        taxMode: schema.salesInvoices.taxMode,
      })
      .from(schema.salesInvoiceLines)
      .innerJoin(
        schema.salesInvoices,
        eq(schema.salesInvoiceLines.salesInvoiceId, schema.salesInvoices.id),
      )
      .where(
        and(
          eq(schema.salesInvoices.companyId, companyId),
          ne(schema.salesInvoices.status, 'cancelled'),
          eq(schema.salesInvoiceLines.itemId, query.itemId),
          query.partyId
            ? eq(schema.salesInvoices.customerId, query.partyId)
            : undefined,
          query.exceptPartyId
            ? ne(schema.salesInvoices.customerId, query.exceptPartyId)
            : undefined,
        ),
      )
      .orderBy(
        desc(schema.salesInvoices.invoiceDate),
        desc(schema.salesInvoices.createdAt),
      )
      .limit(query.limit)
    return rows.map((row) => ({ ...row, taxMode: row.taxMode as TaxMode }))
  }

  /** What a list and its totals are filtered by, paging aside. */
  private listConditions(
    companyId: string,
    options?: ListQueryOptions,
  ): Array<SQL> {
    const conditions: Array<SQL> = [
      eq(schema.salesInvoices.companyId, companyId),
    ]
    // A cancelled invoice is neither paid nor waiting to be paid.
    if (options?.paymentStatus || options?.dueBefore) {
      conditions.push(ne(schema.salesInvoices.status, 'cancelled'))
    }
    if (options?.partyId) {
      conditions.push(eq(schema.salesInvoices.customerId, options.partyId))
    }
    if (options?.paymentStatus) {
      conditions.push(
        eq(schema.salesInvoices.paymentStatus, options.paymentStatus),
      )
    }
    const searchCondition = documentSearchCondition(
      options?.search,
      schema.salesInvoices.invoiceNumber,
      schema.salesInvoices.partyNameSnapshot,
    )
    if (searchCondition) {
      conditions.push(searchCondition)
    }
    if (options?.startDate) {
      conditions.push(gte(schema.salesInvoices.invoiceDate, options.startDate))
    }
    if (options?.endDate) {
      conditions.push(lte(schema.salesInvoices.invoiceDate, options.endDate))
    }
    if (options?.dueBefore) {
      conditions.push(
        sql`${schema.salesInvoices.outstandingAmount}::numeric > 0`,
        sql`coalesce(nullif(${schema.salesInvoices.dueDate}, ''), ${schema.salesInvoices.invoiceDate}) < ${options.dueBefore}`,
      )
    }
    return conditions
  }

  async summarizeByCompanyId(
    companyId: string,
    options: VoucherSummaryOptions,
  ) {
    return summarizeVoucherTable(
      this.database,
      schema.salesInvoices,
      schema.salesInvoices.invoiceDate,
      companyId,
      [
        ...this.listConditions(companyId, options),
        ne(schema.salesInvoices.status, 'cancelled'),
      ],
      options.asOf,
    )
  }

  async listByCompanyId(companyId: string, options?: ListQueryOptions) {
    const conditions = this.listConditions(companyId, options)

    const cursor = parseListCursor(options?.cursor)
    if (cursor) {
      conditions.push(
        keysetBeforeCursorCondition(cursor, schema.salesInvoices, {
          date: schema.salesInvoices.invoiceDate,
          createdAt: schema.salesInvoices.createdAt,
          id: schema.salesInvoices.id,
        }),
      )
    }

    const limit = resolveListLimit(options?.limit)
    let query = this.database
      .select()
      .from(schema.salesInvoices)
      .where(and(...conditions))
      .orderBy(
        desc(schema.salesInvoices.invoiceDate),
        desc(schema.salesInvoices.createdAt),
        desc(schema.salesInvoices.id),
      )
      .$dynamic()

    if (limit != null) {
      query = query.limit(limit)
    }

    const invoices = await query

    if (invoices.length === 0) {
      return []
    }

    if (options?.includeLines === false) {
      return invoices.map((invoice) => mapRowsToSalesInvoiceRecord(invoice, []))
    }

    const invoiceIds = invoices.map((invoice) => invoice.id)
    const allLines = await this.database
      .select()
      .from(schema.salesInvoiceLines)
      .where(inArray(schema.salesInvoiceLines.salesInvoiceId, invoiceIds))

    const linesByInvoiceId = new Map<string, Array<SalesInvoiceLineRow>>()
    for (const line of allLines) {
      const group = linesByInvoiceId.get(line.salesInvoiceId) ?? []
      group.push(line)
      linesByInvoiceId.set(line.salesInvoiceId, group)
    }

    return invoices.map((invoice) =>
      mapRowsToSalesInvoiceRecord(
        invoice,
        linesByInvoiceId.get(invoice.id) ?? [],
      ),
    )
  }

  async sumOutstandingByCustomer(companyId: string, customerId: string) {
    const rows = await this.database
      .select({
        total: sql<string>`coalesce(sum(${schema.salesInvoices.outstandingAmount}::numeric), 0)`,
      })
      .from(schema.salesInvoices)
      .where(
        and(
          eq(schema.salesInvoices.companyId, companyId),
          eq(schema.salesInvoices.customerId, customerId),
          sql`${schema.salesInvoices.status} <> 'cancelled'`,
          eq(schema.salesInvoices.paymentMode, 'credit'),
        ),
      )

    const total = rows[0]?.total ?? '0'
    return Number(total).toFixed(2)
  }
}

export function createSalesInvoiceRepository(): SalesInvoiceRepository {
  const database = getDb()
  if (!database) {
    return new InMemorySalesInvoiceRepository()
  }

  return new DrizzleSalesInvoiceRepository(database)
}

export const salesInvoiceRepository = createSalesInvoiceRepository()
