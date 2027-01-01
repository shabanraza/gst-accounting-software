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
  PurchaseBillRecord,
  PurchaseBillRepository,
} from '#/features/purchases/purchase-bill-service.ts'

export class InMemoryPurchaseBillRepository implements PurchaseBillRepository {
  private readonly bills: Array<PurchaseBillRecord> = []

  constructor(
    private readonly notes: CreditDebitNoteRepository = creditDebitNoteRepository,
  ) {}

  async findBySupplierBillNumber(input: {
    companyId: string
    supplierId: string
    supplierBillNumber: string
    financialYearStart: string
  }) {
    return (
      this.bills.find(
        (bill) =>
          bill.companyId === input.companyId &&
          bill.supplierId === input.supplierId &&
          bill.supplierBillNumber === input.supplierBillNumber &&
          bill.status !== 'cancelled' &&
          bill.financialYearStart === input.financialYearStart,
      ) ?? null
    )
  }

  async create(bill: PurchaseBillRecord) {
    this.bills.push(bill)
    return bill
  }

  async findById(id: string) {
    return this.bills.find((bill) => bill.id === id) ?? null
  }

  async lockById(id: string) {
    return this.findById(id)
  }

  async save(bill: PurchaseBillRecord) {
    const index = this.bills.findIndex((item) => item.id === bill.id)
    if (index >= 0) {
      this.bills[index] = bill
    }
    return bill
  }

  async saveLineImeis(
    billId: string,
    lineId: string,
    imeis: Array<{ imei1: string; imei2?: string }>,
  ) {
    const index = this.bills.findIndex((bill) => bill.id === billId)
    if (index < 0) return
    this.bills[index] = {
      ...this.bills[index],
      lines: this.bills[index].lines.map((line) =>
        line.id === lineId ? { ...line, imeis } : line,
      ),
    }
  }

  async listItemPrices(companyId: string, query: ItemPriceQuery) {
    return collectItemPrices(
      this.bills
        .filter(
          (bill) => bill.companyId === companyId && bill.status !== 'cancelled',
        )
        .map((bill) => ({
          ...bill,
          number: bill.supplierBillNumber,
          date: bill.billDate,
          partyId: bill.supplierId,
          partyName: bill.partyNameSnapshot,
        })),
      query,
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

  async listByCompanyId(companyId: string, options?: ListQueryOptions) {
    return applyInMemoryListFilters(
      this.bills.filter(
        (bill) =>
          bill.companyId === companyId &&
          (options?.includeCancelled || bill.status !== 'cancelled') &&
          (!options?.dueBefore ||
            (Number(bill.outstandingAmount) > 0 &&
              bill.dueDate < options.dueBefore)),
      ),
      options,
      (bill) => bill.billDate,
      (bill) => bill.supplierId,
      (bill) => `${bill.supplierBillNumber} ${bill.partyNameSnapshot}`,
      (bill) => bill.paymentStatus,
    ).map((bill) =>
      options?.includeLines === false ? { ...bill, lines: [] } : bill,
    )
  }
}

type PurchaseBillRow = typeof schema.purchaseBills.$inferSelect
type PurchaseBillLineRow = typeof schema.purchaseBillLines.$inferSelect

function mapRowsToPurchaseBillRecord(
  bill: PurchaseBillRow,
  lines: Array<PurchaseBillLineRow>,
): PurchaseBillRecord {
  return {
    id: bill.id,
    companyId: bill.companyId,
    financialYearStart: bill.financialYearStart,
    supplierId: bill.supplierId,
    supplierBillNumber: bill.supplierBillNumber,
    billDate: bill.billDate,
    dueDate: bill.dueDate,
    placeOfSupply: bill.placeOfSupply || '',
    reverseCharge: bill.reverseCharge,
    status: bill.status as PurchaseBillRecord['status'],
    paymentStatus: bill.paymentStatus as PurchaseBillRecord['paymentStatus'],
    taxMode: bill.taxMode as TaxMode,
    narration: bill.narration || '',
    freight: bill.freight || '0.00',
    packing: bill.packing || '0.00',
    roundOff: bill.roundOff || '0.00',
    billDiscount: bill.billDiscount || '0.00',
    godownName: bill.godownName ?? null,
    poReference: bill.poReference || '',
    transportMode: bill.transportMode || '',
    vehicleNo: bill.vehicleNo || '',
    lrNumber: bill.lrNumber || '',
    challanRef: bill.challanRef || '',
    partyNameSnapshot: bill.partyNameSnapshot || '',
    partyGstinSnapshot: bill.partyGstinSnapshot ?? null,
    partyPanSnapshot: bill.partyPanSnapshot || '',
    partyBillingAddressSnapshot: bill.partyBillingAddressSnapshot || '',
    partyShippingAddressSnapshot: bill.partyShippingAddressSnapshot || '',
    partyStateCodeSnapshot: bill.partyStateCodeSnapshot || '',
    partyPhoneSnapshot: bill.partyPhoneSnapshot || '',
    partyEmailSnapshot: bill.partyEmailSnapshot || '',
    taxableAmount: bill.taxableAmount,
    totalGstAmount: bill.totalGstAmount,
    totalAmount: bill.totalAmount,
    tdsRate: bill.tdsRate,
    tdsAmount: bill.tdsAmount,
    outstandingAmount: bill.outstandingAmount,
    ledgerEntryId: bill.ledgerEntryId,
    createdAt: bill.createdAt,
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

export class DrizzlePurchaseBillRepository implements PurchaseBillRepository {
  constructor(private readonly database: AppDatabase) {}

  async findBySupplierBillNumber(input: {
    companyId: string
    supplierId: string
    supplierBillNumber: string
    financialYearStart: string
  }) {
    const bills = await this.database
      .select()
      .from(schema.purchaseBills)
      .where(
        and(
          eq(schema.purchaseBills.companyId, input.companyId),
          eq(schema.purchaseBills.supplierId, input.supplierId),
          eq(schema.purchaseBills.supplierBillNumber, input.supplierBillNumber),
          eq(schema.purchaseBills.financialYearStart, input.financialYearStart),
          ne(schema.purchaseBills.status, 'cancelled'),
        ),
      )
      .limit(1)

    if (bills.length === 0) {
      return null
    }

    const lines = await this.database
      .select()
      .from(schema.purchaseBillLines)
      .where(eq(schema.purchaseBillLines.purchaseBillId, bills[0].id))

    return mapRowsToPurchaseBillRecord(bills[0], lines)
  }

  async create(bill: PurchaseBillRecord) {
    const [createdBill] = await this.database
      .insert(schema.purchaseBills)
      .values({
        id: bill.id,
        companyId: bill.companyId,
        financialYearStart: bill.financialYearStart,
        supplierId: bill.supplierId,
        supplierBillNumber: bill.supplierBillNumber,
        billDate: bill.billDate,
        dueDate: bill.dueDate,
        placeOfSupply: bill.placeOfSupply,
        reverseCharge: bill.reverseCharge,
        status: bill.status,
        paymentStatus: bill.paymentStatus,
        taxMode: bill.taxMode,
        narration: bill.narration,
        freight: bill.freight,
        packing: bill.packing,
        roundOff: bill.roundOff,
        billDiscount: bill.billDiscount,
        godownName: bill.godownName,
        poReference: bill.poReference,
        transportMode: bill.transportMode,
        vehicleNo: bill.vehicleNo,
        lrNumber: bill.lrNumber,
        challanRef: bill.challanRef,
        partyNameSnapshot: bill.partyNameSnapshot,
        partyGstinSnapshot: bill.partyGstinSnapshot,
        partyPanSnapshot: bill.partyPanSnapshot,
        partyBillingAddressSnapshot: bill.partyBillingAddressSnapshot,
        partyShippingAddressSnapshot: bill.partyShippingAddressSnapshot,
        partyStateCodeSnapshot: bill.partyStateCodeSnapshot,
        partyPhoneSnapshot: bill.partyPhoneSnapshot,
        partyEmailSnapshot: bill.partyEmailSnapshot,
        taxableAmount: bill.taxableAmount,
        totalGstAmount: bill.totalGstAmount,
        totalAmount: bill.totalAmount,
        tdsRate: bill.tdsRate ?? '0',
        tdsAmount: bill.tdsAmount ?? '0.00',
        outstandingAmount: bill.outstandingAmount,
        ledgerEntryId: bill.ledgerEntryId,
        createdAt: bill.createdAt,
      })
      .returning()

    const createdLines = await this.database
      .insert(schema.purchaseBillLines)
      .values(
        bill.lines.map((line) => ({
          id: line.id,
          purchaseBillId: bill.id,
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

    return mapRowsToPurchaseBillRecord(createdBill, createdLines)
  }

  async findById(id: string) {
    return this.load(id, false)
  }

  /** Like findById, but row-locks the bill until the transaction ends. */
  async lockById(id: string) {
    return this.load(id, true)
  }

  private async load(id: string, lock: boolean) {
    const query = this.database
      .select()
      .from(schema.purchaseBills)
      .where(eq(schema.purchaseBills.id, id))
      .limit(1)
    const bills = await (lock ? query.for('update') : query)

    if (bills.length === 0) {
      return null
    }

    const lines = await this.database
      .select()
      .from(schema.purchaseBillLines)
      .where(eq(schema.purchaseBillLines.purchaseBillId, bills[0].id))

    return mapRowsToPurchaseBillRecord(bills[0], lines)
  }

  async save(bill: PurchaseBillRecord) {
    await this.database
      .update(schema.purchaseBills)
      .set({
        status: bill.status,
        paymentStatus: bill.paymentStatus,
        outstandingAmount: bill.outstandingAmount,
      })
      .where(eq(schema.purchaseBills.id, bill.id))

    return bill
  }

  async saveLineImeis(
    billId: string,
    lineId: string,
    imeis: Array<{ imei1: string; imei2?: string }>,
  ) {
    await this.database
      .update(schema.purchaseBillLines)
      .set({ imeis })
      .where(
        and(
          eq(schema.purchaseBillLines.purchaseBillId, billId),
          eq(schema.purchaseBillLines.id, lineId),
        ),
      )
  }

  async listItemPrices(
    companyId: string,
    query: ItemPriceQuery,
  ): Promise<Array<ItemPriceRecord>> {
    const rows = await this.database
      .select({
        id: schema.purchaseBillLines.id,
        number: schema.purchaseBills.supplierBillNumber,
        date: schema.purchaseBills.billDate,
        partyId: schema.purchaseBills.supplierId,
        partyName: schema.purchaseBills.partyNameSnapshot,
        quantity: schema.purchaseBillLines.quantity,
        unit: schema.purchaseBillLines.unit,
        rate: schema.purchaseBillLines.rate,
        gstRate: schema.purchaseBillLines.gstRate,
        discountPercent: schema.purchaseBillLines.discountPercent,
        taxMode: schema.purchaseBills.taxMode,
      })
      .from(schema.purchaseBillLines)
      .innerJoin(
        schema.purchaseBills,
        eq(schema.purchaseBillLines.purchaseBillId, schema.purchaseBills.id),
      )
      .where(
        and(
          eq(schema.purchaseBills.companyId, companyId),
          ne(schema.purchaseBills.status, 'cancelled'),
          eq(schema.purchaseBillLines.itemId, query.itemId),
          query.partyId
            ? eq(schema.purchaseBills.supplierId, query.partyId)
            : undefined,
          query.exceptPartyId
            ? ne(schema.purchaseBills.supplierId, query.exceptPartyId)
            : undefined,
        ),
      )
      .orderBy(
        desc(schema.purchaseBills.billDate),
        desc(schema.purchaseBills.createdAt),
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
      eq(schema.purchaseBills.companyId, companyId),
    ]
    if (!options?.includeCancelled) {
      conditions.push(ne(schema.purchaseBills.status, 'cancelled'))
    }
    if (options?.partyId) {
      conditions.push(eq(schema.purchaseBills.supplierId, options.partyId))
    }
    if (options?.paymentStatus) {
      conditions.push(
        eq(schema.purchaseBills.paymentStatus, options.paymentStatus),
      )
    }
    const searchCondition = documentSearchCondition(
      options?.search,
      schema.purchaseBills.supplierBillNumber,
      schema.purchaseBills.partyNameSnapshot,
    )
    if (searchCondition) {
      conditions.push(searchCondition)
    }
    if (options?.startDate) {
      conditions.push(gte(schema.purchaseBills.billDate, options.startDate))
    }
    if (options?.endDate) {
      conditions.push(lte(schema.purchaseBills.billDate, options.endDate))
    }
    if (options?.dueBefore) {
      conditions.push(
        sql`${schema.purchaseBills.outstandingAmount}::numeric > 0`,
        sql`coalesce(nullif(${schema.purchaseBills.dueDate}, ''), ${schema.purchaseBills.billDate}) < ${options.dueBefore}`,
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
      schema.purchaseBills,
      schema.purchaseBills.billDate,
      companyId,
      [
        ...this.listConditions(companyId, options),
        ne(schema.purchaseBills.status, 'cancelled'),
      ],
      options.asOf,
    )
  }

  async listByCompanyId(companyId: string, options?: ListQueryOptions) {
    const conditions = this.listConditions(companyId, options)

    const cursor = parseListCursor(options?.cursor)
    if (cursor) {
      conditions.push(
        keysetBeforeCursorCondition(cursor, schema.purchaseBills, {
          date: schema.purchaseBills.billDate,
          createdAt: schema.purchaseBills.createdAt,
          id: schema.purchaseBills.id,
        }),
      )
    }

    const limit = resolveListLimit(options?.limit)
    let query = this.database
      .select()
      .from(schema.purchaseBills)
      .where(and(...conditions))
      .orderBy(
        desc(schema.purchaseBills.billDate),
        desc(schema.purchaseBills.createdAt),
        desc(schema.purchaseBills.id),
      )
      .$dynamic()

    if (limit != null) {
      query = query.limit(limit)
    }

    const bills = await query

    if (bills.length === 0) {
      return []
    }

    if (options?.includeLines === false) {
      return bills.map((bill) => mapRowsToPurchaseBillRecord(bill, []))
    }

    const billIds = bills.map((bill) => bill.id)
    const allLines = await this.database
      .select()
      .from(schema.purchaseBillLines)
      .where(inArray(schema.purchaseBillLines.purchaseBillId, billIds))

    const linesByBillId = new Map<string, Array<PurchaseBillLineRow>>()
    for (const line of allLines) {
      const group = linesByBillId.get(line.purchaseBillId) ?? []
      group.push(line)
      linesByBillId.set(line.purchaseBillId, group)
    }

    return bills.map((bill) =>
      mapRowsToPurchaseBillRecord(bill, linesByBillId.get(bill.id) ?? []),
    )
  }
}

export function createPurchaseBillRepository(): PurchaseBillRepository {
  const database = getDb()
  if (!database) {
    return new InMemoryPurchaseBillRepository()
  }

  return new DrizzlePurchaseBillRepository(database)
}

export const purchaseBillRepository = createPurchaseBillRepository()
