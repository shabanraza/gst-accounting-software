import { and, eq, ne } from 'drizzle-orm'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'

import type { AppDatabase } from '#/db/client.ts'
import type {
  ExpenseItem,
  ExpenseRecord,
  ExpenseRepository,
} from '#/features/expenses/expense-service.ts'

export class InMemoryExpenseRepository implements ExpenseRepository {
  private expenses: Array<ExpenseRecord> = []

  async create(expense: ExpenseRecord): Promise<ExpenseRecord> {
    this.expenses.push(expense)
    return expense
  }

  async listByCompanyId(
    companyId: string,
    options?: { includeCancelled?: boolean },
  ) {
    return this.expenses.filter(
      (expense) =>
        expense.companyId === companyId &&
        (options?.includeCancelled || expense.status !== 'cancelled'),
    )
  }

  async lockById(companyId: string, id: string) {
    return (
      this.expenses.find(
        (row) => row.companyId === companyId && row.id === id,
      ) ?? null
    )
  }

  async markCancelled(expense: ExpenseRecord) {
    this.expenses = this.expenses.map((row) =>
      row.id === expense.id ? expense : row,
    )
    return expense
  }
}

type ExpenseRow = typeof schema.expenses.$inferSelect

function mapRowToExpenseRecord(row: ExpenseRow): ExpenseRecord {
  return {
    id: row.id,
    companyId: row.companyId,
    expenseDate: row.expenseDate,
    narration: row.narration,
    amount: row.amount,
    taxableAmount: row.taxableAmount ?? row.amount,
    gstRate: row.gstRate,
    gstAmount: row.gstAmount,
    itcClaimed: row.itcClaimed,
    supplierName: row.supplierName,
    supplierGstin: row.supplierGstin,
    billNumber: row.billNumber,
    placeOfSupply: row.placeOfSupply,
    expenseAccountId: row.expenseAccountId,
    paymentAccountId: row.paymentAccountId,
    ledgerEntryId: row.ledgerEntryId,
    expenseNumber: row.expenseNumber,
    items: row.items as Array<ExpenseItem>,
    status: row.status as ExpenseRecord['status'],
    cancelLedgerEntryId: row.cancelLedgerEntryId,
    createdAt: row.createdAt,
  }
}

export class DrizzleExpenseRepository implements ExpenseRepository {
  constructor(private readonly database: AppDatabase) {}

  async create(expense: ExpenseRecord) {
    const [created] = await this.database
      .insert(schema.expenses)
      .values({
        id: expense.id,
        companyId: expense.companyId,
        expenseDate: expense.expenseDate,
        narration: expense.narration,
        amount: expense.amount,
        taxableAmount: expense.taxableAmount,
        gstRate: expense.gstRate,
        gstAmount: expense.gstAmount,
        itcClaimed: expense.itcClaimed,
        supplierName: expense.supplierName,
        supplierGstin: expense.supplierGstin,
        billNumber: expense.billNumber,
        placeOfSupply: expense.placeOfSupply,
        expenseAccountId: expense.expenseAccountId,
        paymentAccountId: expense.paymentAccountId,
        ledgerEntryId: expense.ledgerEntryId,
        expenseNumber: expense.expenseNumber,
        items: expense.items,
        createdAt: expense.createdAt,
      })
      .returning()

    return mapRowToExpenseRecord(created)
  }

  async listByCompanyId(
    companyId: string,
    options?: { includeCancelled?: boolean },
  ) {
    const rows = await this.database
      .select()
      .from(schema.expenses)
      .where(
        and(
          eq(schema.expenses.companyId, companyId),
          options?.includeCancelled
            ? undefined
            : ne(schema.expenses.status, 'cancelled'),
        ),
      )

    return rows.map(mapRowToExpenseRecord)
  }

  async lockById(companyId: string, id: string) {
    const rows = await this.database
      .select()
      .from(schema.expenses)
      .where(
        and(
          eq(schema.expenses.companyId, companyId),
          eq(schema.expenses.id, id),
        ),
      )
      .limit(1)
      .for('update')
    const row = rows.at(0)
    return row ? mapRowToExpenseRecord(row) : null
  }

  async markCancelled(expense: ExpenseRecord) {
    await this.database
      .update(schema.expenses)
      .set({
        status: 'cancelled',
        cancelLedgerEntryId: expense.cancelLedgerEntryId,
      })
      .where(
        and(
          eq(schema.expenses.companyId, expense.companyId),
          eq(schema.expenses.id, expense.id),
        ),
      )
    return expense
  }
}

export function createExpenseRepository(): ExpenseRepository {
  const database = getDb()
  if (!database) {
    return new InMemoryExpenseRepository()
  }

  return new DrizzleExpenseRepository(database)
}

export const expenseRepository = createExpenseRepository()
