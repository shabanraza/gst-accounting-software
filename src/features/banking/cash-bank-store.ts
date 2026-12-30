import { and, asc, eq } from 'drizzle-orm'

import { getDb } from '#/db/client.ts'
import * as schema from '#/db/schema.ts'

import type { AppDatabase } from '#/db/client.ts'
import type {
  BankAccountRecord,
  CashBankEntryRecord,
  CashBankRepository,
  LoanAccountRecord,
} from '#/features/banking/cash-bank-service.ts'

function upsert<T extends { id: string }>(rows: Array<T>, record: T) {
  const index = rows.findIndex((row) => row.id === record.id)
  if (index >= 0) rows[index] = { ...record }
  else rows.push({ ...record })
  return record
}

export class InMemoryCashBankRepository implements CashBankRepository {
  private readonly bankAccounts: Array<BankAccountRecord> = []
  private readonly loans: Array<LoanAccountRecord> = []
  private readonly entries: Array<CashBankEntryRecord> = []

  async listBankAccounts(companyId: string) {
    return this.bankAccounts.filter((row) => row.companyId === companyId)
  }

  async saveBankAccount(record: BankAccountRecord) {
    return upsert(this.bankAccounts, record)
  }

  async listLoans(companyId: string) {
    return this.loans.filter((row) => row.companyId === companyId)
  }

  async lockLoan(companyId: string, id: string) {
    return (
      this.loans.find((row) => row.companyId === companyId && row.id === id) ??
      null
    )
  }

  async saveLoan(record: LoanAccountRecord) {
    return upsert(this.loans, record)
  }

  async listEntries(companyId: string, options?: { loanAccountId?: string }) {
    return this.entries.filter(
      (row) =>
        row.companyId === companyId &&
        (!options?.loanAccountId ||
          row.loanAccountId === options.loanAccountId),
    )
  }

  async lockEntry(companyId: string, id: string) {
    return (
      this.entries.find(
        (row) => row.companyId === companyId && row.id === id,
      ) ?? null
    )
  }

  async saveEntry(record: CashBankEntryRecord) {
    return upsert(this.entries, record)
  }
}

export class DrizzleCashBankRepository implements CashBankRepository {
  constructor(private readonly database: AppDatabase) {}

  async listBankAccounts(companyId: string) {
    const rows = await this.database
      .select()
      .from(schema.bankAccounts)
      .where(eq(schema.bankAccounts.companyId, companyId))
      .orderBy(asc(schema.bankAccounts.createdAt))
    return rows as Array<BankAccountRecord>
  }

  async saveBankAccount(record: BankAccountRecord) {
    const { id, companyId, createdAt, ...changes } = record
    await this.database
      .insert(schema.bankAccounts)
      .values(record)
      .onConflictDoUpdate({
        target: schema.bankAccounts.id,
        set: changes,
        setWhere: eq(schema.bankAccounts.companyId, companyId),
      })
    return record
  }

  async listLoans(companyId: string) {
    const rows = await this.database
      .select()
      .from(schema.loanAccounts)
      .where(eq(schema.loanAccounts.companyId, companyId))
      .orderBy(asc(schema.loanAccounts.createdAt))
    return rows as Array<LoanAccountRecord>
  }

  async lockLoan(companyId: string, id: string) {
    const rows = await this.database
      .select()
      .from(schema.loanAccounts)
      .where(
        and(
          eq(schema.loanAccounts.companyId, companyId),
          eq(schema.loanAccounts.id, id),
        ),
      )
      .limit(1)
      .for('update')
    return (rows.at(0) as LoanAccountRecord | undefined) ?? null
  }

  async saveLoan(record: LoanAccountRecord) {
    const { id, companyId, createdAt, ...changes } = record
    await this.database
      .insert(schema.loanAccounts)
      .values(record)
      .onConflictDoUpdate({
        target: schema.loanAccounts.id,
        set: changes,
        setWhere: eq(schema.loanAccounts.companyId, companyId),
      })
    return record
  }

  async listEntries(companyId: string, options?: { loanAccountId?: string }) {
    const filters = [eq(schema.cashBankEntries.companyId, companyId)]
    if (options?.loanAccountId) {
      filters.push(
        eq(schema.cashBankEntries.loanAccountId, options.loanAccountId),
      )
    }
    const rows = await this.database
      .select()
      .from(schema.cashBankEntries)
      .where(and(...filters))
      .orderBy(asc(schema.cashBankEntries.createdAt))
    return rows as Array<CashBankEntryRecord>
  }

  async lockEntry(companyId: string, id: string) {
    const rows = await this.database
      .select()
      .from(schema.cashBankEntries)
      .where(
        and(
          eq(schema.cashBankEntries.companyId, companyId),
          eq(schema.cashBankEntries.id, id),
        ),
      )
      .limit(1)
      .for('update')
    return (rows.at(0) as CashBankEntryRecord | undefined) ?? null
  }

  /** Posted entries only ever change their cancelled state. */
  async saveEntry(record: CashBankEntryRecord) {
    await this.database
      .insert(schema.cashBankEntries)
      .values(record)
      .onConflictDoUpdate({
        target: schema.cashBankEntries.id,
        set: {
          status: record.status,
          cancelLedgerEntryId: record.cancelLedgerEntryId,
        },
        setWhere: eq(schema.cashBankEntries.companyId, record.companyId),
      })
    return record
  }
}

export function createCashBankRepository(): CashBankRepository {
  const database = getDb()
  return database
    ? new DrizzleCashBankRepository(database)
    : new InMemoryCashBankRepository()
}

export const cashBankRepository = createCashBankRepository()
