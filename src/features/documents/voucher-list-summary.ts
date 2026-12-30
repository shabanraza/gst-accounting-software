import Decimal from 'decimal.js'
import { and, count, eq, sql } from 'drizzle-orm'
import type { AnyColumn, SQL } from 'drizzle-orm'

import * as schema from '#/db/schema.ts'
import { localCalendarDate, parseCalendarDate } from '#/lib/calendar-date.ts'

import type { ListQueryOptions } from '#/lib/list-query.ts'
import type { AppDatabase } from '#/db/client.ts'
import type { CreditDebitNoteRepository } from '#/features/returns/credit-debit-note-service.ts'

export type VoucherSummaryOptions = ListQueryOptions & {
  /** The day (`YYYY-MM-DD`) that overdue and due soon are counted from. */
  asOf: string
}

/**
 * Totals of every live document a filter matches. They add up:
 * total = settled + returned + outstanding.
 */
export type VoucherListSummary = {
  count: number
  totalAmount: string
  /** Paid in money, so without what came back as a credit or debit note. */
  settledAmount: string
  returnedAmount: string
  outstandingAmount: string
  overdueAmount: string
  dueTodayAmount: string
  /** Due after today, within 30 days. */
  dueSoonAmount: string
}

const DUE_SOON_DAYS = 30

function dueSoonEnd(asOf: string) {
  const date = parseCalendarDate(asOf)
  date.setDate(date.getDate() + DUE_SOON_DAYS)
  return localCalendarDate(date)
}

type SummarizedVoucher = {
  id: string
  totalAmount: string
  outstandingAmount: string
  dueDate: string
}

export async function summarizeVouchers(
  rows: Array<SummarizedVoucher>,
  notes: CreditDebitNoteRepository,
  companyId: string,
  asOf: string,
): Promise<VoucherListSummary> {
  const ids = new Set(rows.map((row) => row.id))
  const returned = (await notes.listByCompanyId(companyId))
    .filter(
      (note) => note.referenceDocumentId && ids.has(note.referenceDocumentId),
    )
    .reduce((sum, note) => sum.plus(note.totalAmount), new Decimal(0))
  const soonEnd = dueSoonEnd(asOf)
  const sum = (
    amount: (row: SummarizedVoucher) => string,
    when: (row: SummarizedVoucher) => boolean = () => true,
  ) =>
    rows
      .filter(when)
      .reduce((total, row) => total.plus(amount(row)), new Decimal(0))
      .toFixed(2)
  const due = (row: SummarizedVoucher) => row.outstandingAmount

  return withSettled({
    count: rows.length,
    totalAmount: sum((row) => row.totalAmount),
    returnedAmount: returned.toFixed(2),
    outstandingAmount: sum(due),
    overdueAmount: sum(due, (row) => row.dueDate < asOf),
    dueTodayAmount: sum(due, (row) => row.dueDate === asOf),
    dueSoonAmount: sum(
      due,
      (row) => row.dueDate > asOf && row.dueDate <= soonEnd,
    ),
  })
}

function withSettled(
  totals: Omit<VoucherListSummary, 'settledAmount'>,
): VoucherListSummary {
  return {
    ...totals,
    settledAmount: new Decimal(totals.totalAmount)
      .minus(totals.outstandingAmount)
      .minus(totals.returnedAmount)
      .toFixed(2),
  }
}

/** The same totals, added up by the database. */
export async function summarizeVoucherTable(
  database: AppDatabase,
  table: typeof schema.salesInvoices | typeof schema.purchaseBills,
  documentDate: AnyColumn,
  companyId: string,
  conditions: Array<SQL>,
  asOf: string,
): Promise<VoucherListSummary> {
  const dueDate = sql`coalesce(nullif(${table.dueDate}, ''), ${documentDate})`
  const outstanding = sql`${table.outstandingAmount}::numeric`
  const total = (amount: SQL, when?: SQL) =>
    when
      ? sql<string>`coalesce(sum(${amount}) filter (where ${when}), 0)`
      : sql<string>`coalesce(sum(${amount}), 0)`
  const returns = database
    .select({
      documentId: schema.creditDebitNotes.referenceDocumentId,
      amount:
        sql<string>`sum(${schema.creditDebitNotes.totalAmount}::numeric)`.as(
          'returned_amount',
        ),
    })
    .from(schema.creditDebitNotes)
    .where(eq(schema.creditDebitNotes.companyId, companyId))
    .groupBy(schema.creditDebitNotes.referenceDocumentId)
    .as('returns')

  const rows = await database
    .select({
      count: count(),
      totalAmount: total(sql`${table.totalAmount}::numeric`),
      returnedAmount: total(sql`${returns.amount}`),
      outstandingAmount: total(outstanding),
      overdueAmount: total(outstanding, sql`${dueDate} < ${asOf}`),
      dueTodayAmount: total(outstanding, sql`${dueDate} = ${asOf}`),
      dueSoonAmount: total(
        outstanding,
        sql`${dueDate} > ${asOf} and ${dueDate} <= ${dueSoonEnd(asOf)}`,
      ),
    })
    .from(table)
    .leftJoin(returns, sql`${returns.documentId} = ${table.id}::text`)
    .where(and(...conditions))

  const row = rows.at(0)
  const money = (value: string | undefined) =>
    new Decimal(value ?? 0).toFixed(2)
  return withSettled({
    count: Number(row?.count ?? 0),
    totalAmount: money(row?.totalAmount),
    returnedAmount: money(row?.returnedAmount),
    outstandingAmount: money(row?.outstandingAmount),
    overdueAmount: money(row?.overdueAmount),
    dueTodayAmount: money(row?.dueTodayAmount),
    dueSoonAmount: money(row?.dueSoonAmount),
  })
}
