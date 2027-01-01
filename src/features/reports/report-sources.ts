import { inBaseUnit } from '#/features/inventory/unit-conversion.ts'
import Decimal from 'decimal.js'

import { isCashOrBankLedger } from '#/features/accounting/chart-of-accounts.ts'
import { needsRestock } from '#/features/inventory/low-stock.ts'
import { runReportInMemory } from '#/features/reports/report-engine.ts'
import { KIND_LABELS } from '#/features/reports/report-specs.ts'
import { purchaseValue } from '#/features/purchases/purchase-bill-service.ts'
import { activeSalePayments } from '#/features/sales/sale-payments.ts'

import type { LedgerAccountRepository } from '#/features/accounting/chart-of-accounts.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type { CashBankRepository } from '#/features/banking/cash-bank-service.ts'
import type { ExpenseRepository } from '#/features/expenses/expense-service.ts'
import type { ItemRepository } from '#/features/inventory/item-service.ts'
import type {
  StockBalanceRepository,
  StockMovementRecord,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'
import type { PartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type { PaymentVoucherRepository } from '#/features/payments/payment-voucher-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import type { PurchaseOrderRepository } from '#/features/purchases/purchase-order-service.ts'
import type {
  ReportQuery,
  ReportRepository,
  ReportRow,
} from '#/features/reports/report-engine.ts'
import type { ReportSource } from '#/features/reports/report-specs.ts'
import type {
  CreditDebitNoteRecord,
  CreditDebitNoteRepository,
} from '#/features/returns/credit-debit-note-service.ts'
import type { SalesDocumentRepository } from '#/features/sales-documents/sales-document-service.ts'
import type { SalesInvoiceRepository } from '#/features/sales/sales-invoice-service.ts'

export type ReportRepositories = {
  invoices: Pick<SalesInvoiceRepository, 'listByCompanyId'>
  bills: Pick<PurchaseBillRepository, 'listByCompanyId'>
  notes: Pick<CreditDebitNoteRepository, 'listByCompanyId'>
  stock: Pick<StockMovementRepository, 'listByCompanyId'> &
    Pick<StockBalanceRepository, 'listBalancesByCompany'>
  items: Pick<ItemRepository, 'listByCompanyId'>
  parties: Pick<PartyRepository, 'listByCompanyId'>
  ledgers: Pick<LedgerAccountRepository, 'listByCompanyId'>
  postings: Pick<LedgerPostingRepository, 'listByCompanyId'>
  vouchers: Pick<PaymentVoucherRepository, 'listByCompanyId'>
  openingBalances: Pick<PartyOpeningBalanceRepository, 'listByCompanyId'>
  expenses: Pick<ExpenseRepository, 'listByCompanyId'>
  cashBank: Pick<CashBankRepository, 'listEntries'>
  salesDocuments: Pick<SalesDocumentRepository, 'listByCompanyId'>
  purchaseOrders: Pick<PurchaseOrderRepository, 'listByCompanyId'>
}

export const CHARGES_LABEL = 'Charges and bill discount'
export const NO_CATEGORY_LABEL = 'No category'
export const NO_SALESPERSON_LABEL = 'No salesperson'

type Money = Decimal.Value | null | undefined

const ZERO = new Decimal(0)
const dec = (value: Money) => new Decimal(value || 0)
const text = (value: Money) => dec(value).toFixed()
const minus = (value: Money) => dec(value).neg().toFixed()
const sum = <T>(rows: Array<T>, pick: (row: T) => Money) =>
  rows.reduce((total, row) => total.plus(pick(row) || 0), ZERO)

function groupBy<T>(rows: Array<T>, key: (row: T) => string) {
  const groups = new Map<string, Array<T>>()
  for (const row of rows) {
    const list = groups.get(key(row))
    if (list) list.push(row)
    else groups.set(key(row), [row])
  }
  return groups
}

type StockReturn = {
  id: string
  date: string
  createdAt: number
  movements: Array<StockMovementRecord>
}

/**
 * Pairs a credit or debit note with the stock its return moved. They are
 * written in one request but not linked, so each must be the other's closest
 * in time on the same date.
 */
function matchReturns(
  notes: Array<CreditDebitNoteRecord>,
  movements: Array<StockMovementRecord>,
  side: 'credit' | 'debit',
) {
  const referenceType = side === 'credit' ? 'sales_return' : 'purchase_return'
  const returns = [
    ...groupBy(
      movements.filter((row) => row.referenceType === referenceType),
      (row) => row.referenceId,
    ),
  ].map(([id, rows]): StockReturn => ({
    id,
    date: rows[0].occurredOn,
    createdAt: Math.min(...rows.map((row) => row.createdAt.getTime())),
    movements: rows,
  }))
  const own = notes.filter((note) => note.noteType === side)
  const gap = (note: CreditDebitNoteRecord, entry: StockReturn) =>
    Math.abs(note.createdAt.getTime() - entry.createdAt)
  const closest = <T>(
    list: Array<T>,
    distance: (row: T) => number,
    id: (row: T) => string,
  ) =>
    [...list].sort(
      (a, b) => distance(a) - distance(b) || (id(a) < id(b) ? -1 : 1),
    )[0] as T | undefined

  const byNote = new Map<string, StockReturn>()
  for (const note of own) {
    const entry = closest(
      returns.filter((row) => row.date === note.noteDate),
      (row) => gap(note, row),
      (row) => row.id,
    )
    if (!entry) continue
    const back = closest(
      own.filter((row) => row.noteDate === entry.date),
      (row) => gap(row, entry),
      (row) => row.id,
    )
    if (back?.id === note.id) byNote.set(note.id, entry)
  }
  return byNote
}

type DocumentLine = {
  id: string
  itemId: string
  quantity: string
  unit: string
  unitFactor?: string
  gstRate: string
  taxableAmount: string
  gstAmount: string
}

/**
 * Notes keep totals only, so the value is spread over the bill's lines: by
 * what came back at the billed price, or over the whole bill when no stock
 * did. The last line takes the rounding difference.
 */
function returnLines(
  note: CreditDebitNoteRecord,
  lines: Array<DocumentLine>,
  returned: StockReturn | undefined,
) {
  const billed = groupBy(lines, (line) => line.itemId)
  const back = groupBy(returned?.movements ?? [], (row) => row.itemId)
  const share = (line: DocumentLine, amount: Money) => {
    const total = sum(billed.get(line.itemId) ?? [], (row) =>
      inBaseUnit(row.quantity, row.unitFactor),
    )
    return total.isZero()
      ? ZERO
      : dec(amount)
          .mul(sum(back.get(line.itemId) ?? [], (row) => row.quantity))
          .div(total)
  }
  const byStock = lines.map((line) => share(line, line.taxableAmount))
  const usesStock = byStock.some((weight) => weight.gt(0))
  const weighted = lines
    .map((line, index) => ({
      line,
      weight: usesStock ? byStock[index] : dec(line.taxableAmount),
      quantity: usesStock
        ? share(line, inBaseUnit(line.quantity, line.unitFactor))
        : ZERO,
    }))
    .filter((entry) => entry.weight.gt(0))
    .sort((a, b) => (a.line.id < b.line.id ? -1 : 1))
  const total = sum(weighted, (entry) => entry.weight)
  const split = (amount: string) => {
    let left = dec(amount)
    return weighted.map((entry, index) => {
      const part =
        index === weighted.length - 1
          ? left
          : dec(amount).mul(entry.weight).div(total).toDecimalPlaces(2)
      left = left.minus(part)
      return part
    })
  }
  const taxable = split(note.taxableAmount)
  const gst = split(note.totalGstAmount)
  return weighted.map((entry, index) => ({
    line: entry.line,
    quantity: entry.quantity,
    taxable: taxable[index],
    gst: gst[index],
  }))
}

/** Reads the report rows through the existing repositories. */
class SourceRows {
  constructor(
    private readonly repositories: ReportRepositories,
    private readonly companyId: string,
  ) {}

  private async trade() {
    const { invoices, bills, notes, stock, parties } = this.repositories
    const [allInvoices, allBills, allNotes, movements, partyList] =
      await Promise.all([
        invoices.listByCompanyId(this.companyId),
        bills.listByCompanyId(this.companyId, { includeCancelled: true }),
        notes.listByCompanyId(this.companyId),
        stock.listByCompanyId(this.companyId),
        parties.listByCompanyId(this.companyId),
      ])
    const names = new Map(partyList.map((party) => [party.id, party.name]))
    return {
      allInvoices,
      allBills,
      invoices: allInvoices.filter((row) => row.status !== 'cancelled'),
      bills: allBills.filter((row) => row.status !== 'cancelled'),
      notes: allNotes,
      movements,
      partyName: (id: string) => names.get(id) ?? '',
      returnsByNote: new Map([
        ...matchReturns(allNotes, movements, 'credit'),
        ...matchReturns(allNotes, movements, 'debit'),
      ]),
    }
  }

  async documents(): Promise<Array<ReportRow>> {
    const { vouchers, expenses, cashBank, ledgers } = this.repositories
    const [trade, voucherList, expenseList, entries, accounts] =
      await Promise.all([
        this.trade(),
        vouchers.listByCompanyId(this.companyId),
        expenses.listByCompanyId(this.companyId),
        cashBank.listEntries(this.companyId),
        ledgers.listByCompanyId(this.companyId),
      ])
    const accountById = new Map(accounts.map((row) => [row.id, row]))
    const isMoney = (id: string) => {
      const account = accountById.get(id)
      return Boolean(account && isCashOrBankLedger(account))
    }
    const saleCost = groupBy(
      trade.movements.filter((row) => row.referenceType === 'sales_invoice'),
      (row) => row.referenceId,
    )
    const salespersonByInvoice = new Map(
      trade.allInvoices.map((row) => [row.id, row.salesperson]),
    )
    const rows: Array<ReportRow> = []
    const add = (
      row: ReportRow & { id: string; kind: string },
      amounts: {
        net?: Money
        gst?: Money
        total?: Money
        amount?: Money
        balance?: Money
        moneyIn?: Money
        moneyOut?: Money
        discount?: Money
        cost?: Money
        profit?: Money
      },
    ) => {
      const filled: ReportRow = {
        docId: row.id,
        partyId: null,
        partyName: '',
        category: '',
        salesperson: '',
        // How the money itself moved; a credit sale's receipts carry theirs.
        mode: '',
        paidBy: KIND_LABELS[row.mode ?? ''] ?? '',
        ...row,
      }
      for (const field of [
        'net',
        'gst',
        'total',
        'amount',
        'balance',
        'moneyIn',
        'moneyOut',
        'discount',
        'cost',
        'profit',
      ] as const) {
        filled[field] = text(amounts[field])
      }
      rows.push(filled)
    }

    for (const invoice of trade.invoices) {
      const net = dec(invoice.totalAmount)
        .minus(invoice.totalGstAmount)
        .minus(invoice.tcsAmount || 0)
      const cost = sum(saleCost.get(invoice.id) ?? [], (row) => row.value)
      add(
        {
          id: invoice.id,
          kind: 'sale',
          date: invoice.invoiceDate,
          createdAt: String(invoice.createdAt.getTime()),
          number: invoice.invoiceNumber,
          partyId: invoice.customerId,
          partyName: trade.partyName(invoice.customerId),
          salesperson: invoice.salesperson || NO_SALESPERSON_LABEL,
          entryId: invoice.ledgerEntryId,
          ...(invoice.paymentMode === 'cash'
            ? { mode: 'cash' }
            : {
                paidBy: [
                  ...new Set(
                    activeSalePayments(invoice.payments).map(
                      (payment) => KIND_LABELS[payment.mode],
                    ),
                  ),
                ].join(' + '),
              }),
        },
        {
          net,
          gst: invoice.totalGstAmount,
          total: invoice.totalAmount,
          amount: invoice.totalAmount,
          balance: invoice.outstandingAmount,
          moneyIn: invoice.paymentMode === 'cash' ? invoice.totalAmount : 0,
          discount: sum(invoice.lines, (line) => line.discountAmount).plus(
            dec(invoice.billDiscount),
          ),
          cost,
          profit: net.minus(cost),
        },
      )
    }
    for (const bill of trade.bills) {
      // Under reverse charge the supplier's total has no GST in it.
      const gst = bill.reverseCharge ? '0' : bill.totalGstAmount
      add(
        {
          id: bill.id,
          kind: 'purchase',
          date: bill.billDate,
          createdAt: String(bill.createdAt.getTime()),
          number: bill.supplierBillNumber,
          partyId: bill.supplierId,
          partyName: trade.partyName(bill.supplierId),
          entryId: bill.ledgerEntryId,
        },
        {
          net: dec(purchaseValue(bill)).minus(gst),
          gst,
          total: purchaseValue(bill),
          amount: purchaseValue(bill),
          balance: bill.outstandingAmount,
          discount: sum(bill.lines, (line) => line.discountAmount).plus(
            dec(bill.billDiscount),
          ),
        },
      )
    }
    for (const note of trade.notes) {
      const isSale = note.noteType === 'credit'
      const cost = isSale
        ? sum(
            trade.returnsByNote.get(note.id)?.movements ?? [],
            (row) => row.value,
          )
        : ZERO
      add(
        {
          id: note.id,
          docId: note.referenceDocumentId,
          kind: isSale ? 'sale_return' : 'purchase_return',
          date: note.noteDate,
          createdAt: String(note.createdAt.getTime()),
          number: note.noteNumber,
          partyId: note.partyId,
          partyName: trade.partyName(note.partyId),
          salesperson: isSale
            ? salespersonByInvoice.get(note.referenceDocumentId ?? '') ||
              NO_SALESPERSON_LABEL
            : '',
          entryId: note.ledgerEntryId,
        },
        {
          net: minus(note.taxableAmount),
          // A return on a reverse charge bill gives no GST back.
          gst: dec(note.taxableAmount).minus(note.totalAmount),
          total: minus(note.totalAmount),
          amount: note.totalAmount,
          cost: cost.neg(),
          profit: isSale ? cost.minus(note.taxableAmount) : 0,
        },
      )
    }
    for (const voucher of voucherList) {
      if (voucher.status === 'cancelled') continue
      const isReceipt = voucher.kind === 'receipt'
      add(
        {
          id: voucher.id,
          kind: voucher.kind,
          date: voucher.voucherDate,
          createdAt: String(voucher.createdAt.getTime()),
          number: voucher.voucherNumber,
          partyId: voucher.partyId,
          partyName: trade.partyName(voucher.partyId),
          mode: voucher.mode,
          entryId: voucher.ledgerEntryId,
          otherEntryId: voucher.cheque?.ledgerEntryId ?? null,
        },
        {
          amount: voucher.amount,
          moneyIn: isReceipt ? voucher.amount : 0,
          moneyOut: isReceipt ? 0 : voucher.amount,
        },
      )
    }
    for (const expense of expenseList) {
      add(
        {
          id: expense.id,
          kind: 'expense',
          date: expense.expenseDate,
          createdAt: String(expense.createdAt.getTime()),
          number: expense.expenseNumber || expense.billNumber,
          partyName: expense.narration || expense.supplierName,
          category:
            accountById.get(expense.expenseAccountId)?.name ?? 'Expenses',
          mode:
            accountById.get(expense.paymentAccountId)?.systemKey === 'cash'
              ? 'cash'
              : 'bank',
          entryId: expense.ledgerEntryId,
        },
        {
          net: expense.taxableAmount,
          gst: expense.gstAmount,
          total: expense.amount,
          amount: expense.amount,
          moneyOut: expense.amount,
        },
      )
    }
    for (const entry of entries) {
      if (entry.status === 'cancelled') continue
      const into = isMoney(entry.toAccountId)
      const outOf = isMoney(entry.fromAccountId)
      const name = (id: string) => accountById.get(id)?.name ?? ''
      add(
        {
          id: entry.id,
          kind: entry.kind.startsWith('loan') ? 'loan' : entry.kind,
          date: entry.entryDate,
          createdAt: String(entry.createdAt.getTime()),
          number: entry.entryNumber,
          partyName: `${name(entry.fromAccountId)} to ${name(entry.toAccountId)}`,
          entryId: entry.ledgerEntryId,
        },
        {
          amount: entry.amount,
          moneyIn: into && !outOf ? entry.amount : 0,
          moneyOut: outOf && !into ? entry.amount : 0,
        },
      )
    }
    return rows
  }

  async lines(): Promise<Array<ReportRow>> {
    const { items, expenses } = this.repositories
    const [trade, itemList, expenseList] = await Promise.all([
      this.trade(),
      items.listByCompanyId(this.companyId),
      expenses.listByCompanyId(this.companyId),
    ])
    const itemById = new Map(itemList.map((item) => [item.id, item]))
    const rows: Array<ReportRow> = []
    const add = (input: {
      id: string
      part: 'line' | 'charge' | 'cost' | 'expense'
      kind: string
      date: string
      partyId?: string | null
      itemId?: string
      gstRate?: string
      quantity?: Decimal
      net?: Decimal
      gst?: Decimal
      cost?: Decimal
    }) => {
      const item = input.itemId ? itemById.get(input.itemId) : undefined
      const net = input.net ?? ZERO
      const gst = input.gst ?? ZERO
      const cost = input.cost ?? ZERO
      const quantity = input.quantity ?? ZERO
      rows.push({
        id: input.id,
        part: input.part,
        kind: input.kind,
        date: input.date,
        partyId: input.partyId ?? null,
        partyName: input.partyId ? trade.partyName(input.partyId) : '',
        itemId: item?.id ?? 'charges',
        itemName: item?.name ?? CHARGES_LABEL,
        category: item ? item.itemGroup || NO_CATEGORY_LABEL : CHARGES_LABEL,
        hsn: item?.hsnCode ?? '',
        unit: item?.baseUnit ?? '',
        gstRate: dec(input.gstRate).toFixed(2),
        quantity: quantity.toFixed(),
        returned: input.kind === 'sale_return' ? quantity.neg().toFixed() : '0',
        net: net.toFixed(),
        gst: gst.toFixed(),
        total: net.plus(gst).toFixed(),
        cost: cost.toFixed(),
        profit: net.minus(cost).toFixed(),
      })
    }
    const addDocument = (
      kind: 'sale' | 'purchase',
      document: {
        id: string
        date: string
        partyId: string
        /** Total less GST. */
        net: Decimal
        lines: Array<DocumentLine>
      },
    ) => {
      const base = { kind, date: document.date, partyId: document.partyId }
      for (const line of document.lines) {
        add({
          ...base,
          id: line.id,
          part: 'line',
          itemId: line.itemId,
          gstRate: line.gstRate,
          quantity: dec(inBaseUnit(line.quantity, line.unitFactor)),
          net: dec(line.taxableAmount),
          gst: dec(line.gstAmount),
        })
      }
      const charges = document.net.minus(
        sum(document.lines, (line) => line.taxableAmount),
      )
      if (!charges.isZero()) {
        add({ ...base, id: document.id, part: 'charge', net: charges })
      }
    }
    for (const invoice of trade.invoices) {
      addDocument('sale', {
        id: invoice.id,
        date: invoice.invoiceDate,
        partyId: invoice.customerId,
        net: dec(invoice.totalAmount)
          .minus(invoice.totalGstAmount)
          .minus(invoice.tcsAmount || 0),
        lines: invoice.lines,
      })
    }
    for (const bill of trade.bills) {
      addDocument('purchase', {
        id: bill.id,
        date: bill.billDate,
        partyId: bill.supplierId,
        net: dec(purchaseValue(bill)).minus(
          bill.reverseCharge ? 0 : bill.totalGstAmount,
        ),
        lines: bill.lines,
      })
    }
    const linesById = new Map<string, Array<DocumentLine>>([
      ...trade.allInvoices.map((row) => [row.id, row.lines] as const),
      ...trade.allBills.map((row) => [row.id, row.lines] as const),
    ])
    for (const note of trade.notes) {
      for (const part of returnLines(
        note,
        linesById.get(note.referenceDocumentId ?? '') ?? [],
        trade.returnsByNote.get(note.id),
      )) {
        add({
          id: `${note.id}:${part.line.id}`,
          part: 'line',
          kind: note.noteType === 'credit' ? 'sale_return' : 'purchase_return',
          date: note.noteDate,
          partyId: note.partyId,
          itemId: part.line.itemId,
          gstRate: part.line.gstRate,
          quantity: part.quantity.neg(),
          net: part.taxable.neg(),
          gst: part.gst.neg(),
        })
      }
    }
    const invoiceParty = new Map(
      trade.invoices.map((row) => [row.id, row.customerId]),
    )
    const returnParty = new Map(
      trade.notes.flatMap((note) => {
        const match = trade.returnsByNote.get(note.id)
        return match ? [[match.id, note.partyId] as const] : []
      }),
    )
    for (const row of trade.movements) {
      const isSale = row.referenceType === 'sales_invoice'
      if (!isSale && row.referenceType !== 'sales_return') continue
      if (isSale && !invoiceParty.has(row.referenceId)) continue
      add({
        id: row.id,
        part: 'cost',
        kind: isSale ? 'sale' : 'sale_return',
        date: row.occurredOn,
        partyId: isSale
          ? invoiceParty.get(row.referenceId)
          : returnParty.get(row.referenceId),
        itemId: row.itemId,
        cost: isSale ? dec(row.value) : dec(row.value).neg(),
      })
    }
    for (const expense of expenseList) {
      if (!expense.itcClaimed) continue
      add({
        id: expense.id,
        part: 'expense',
        kind: 'expense',
        date: expense.expenseDate,
        gstRate: expense.gstRate,
        net: dec(expense.taxableAmount),
        gst: dec(expense.gstAmount),
      })
    }
    return rows
  }

  async cash(accountId?: string): Promise<Array<ReportRow>> {
    const { ledgers, postings, invoices, vouchers, expenses, cashBank } =
      this.repositories
    const [documents, accounts, entries, sales, voucherList, spent, moved] =
      await Promise.all([
        this.documents(),
        ledgers.listByCompanyId(this.companyId),
        postings.listByCompanyId(this.companyId),
        invoices.listByCompanyId(this.companyId, { includeLines: false }),
        vouchers.listByCompanyId(this.companyId),
        expenses.listByCompanyId(this.companyId, { includeCancelled: true }),
        cashBank.listEntries(this.companyId),
      ])
    const cashIds = new Set(
      accounts
        .filter(isCashOrBankLedger)
        .map((account) => account.id)
        .filter((id) => !accountId || id === accountId),
    )
    const documentByEntry = new Map<string, ReportRow>()
    for (const row of documents) {
      if (row.entryId) documentByEntry.set(row.entryId, row)
      if (row.otherEntryId) documentByEntry.set(row.otherEntryId, row)
    }
    const cancelledSales = sales.filter((row) => row.status === 'cancelled')
    const reversals = new Set(
      cancelledSales.map(
        (row) =>
          `${row.invoiceDate}|Cancellation of sales invoice ${row.invoiceNumber}`,
      ),
    )
    const skipped = new Set<string | null>([
      ...cancelledSales.map((row) => row.ledgerEntryId),
      ...[...voucherList, ...spent, ...moved]
        .filter((row) => row.status === 'cancelled')
        .flatMap((row) => [row.ledgerEntryId, row.cancelLedgerEntryId]),
    ])
    return entries.flatMap((entry) => {
      if (skipped.has(entry.id)) return []
      if (
        entry.voucherType === 'sales' &&
        reversals.has(`${entry.entryDate}|${entry.narration}`)
      ) {
        return []
      }
      const net = sum(
        entry.lines.filter((line) => cashIds.has(line.ledgerAccountId)),
        (line) => dec(line.debit).minus(line.credit),
      )
      if (net.isZero()) return []
      const document = documentByEntry.get(entry.id)
      return [
        {
          id: entry.id,
          docId: document?.docId ?? null,
          kind: document?.kind ?? 'journal',
          date: entry.entryDate,
          createdAt: String(entry.createdAt.getTime()),
          number: document?.number ?? '',
          partyName: document?.partyName || entry.narration,
          net: net.toFixed(),
          moneyIn: net.gt(0) ? net.toFixed() : '0',
          moneyOut: net.lt(0) ? net.neg().toFixed() : '0',
        },
      ]
    })
  }

  async stock(): Promise<Array<ReportRow>> {
    const { items, stock } = this.repositories
    const [itemList, balances] = await Promise.all([
      items.listByCompanyId(this.companyId),
      stock.listBalancesByCompany(this.companyId),
    ])
    const balanceByItem = new Map(balances.map((row) => [row.itemId, row]))
    return itemList
      .filter((item) => item.tracksInventory)
      .map((item) => {
        const balance = balanceByItem.get(item.id)
        const quantity = dec(balance?.quantity)
        const value = dec(balance?.value)
        const minimum = dec(item.reorderLevel)
        return {
          id: item.id,
          itemName: item.name,
          category: item.itemGroup || NO_CATEGORY_LABEL,
          unit: item.baseUnit,
          quantity: quantity.toFixed(),
          value: value.toFixed(),
          saleRate: text(item.saleRate),
          averageCost: quantity.gt(0)
            ? value.div(quantity).toDecimalPlaces(2).toFixed()
            : '0',
          reorderLevel: minimum.toFixed(),
          shortBy: Decimal.max(0, minimum.minus(quantity)).toFixed(),
          low: needsRestock({
            quantity: quantity.toFixed(),
            reorderLevel: item.reorderLevel,
            tracksInventory: true,
          })
            ? 'yes'
            : 'no',
        }
      })
  }

  async movements(itemId?: string): Promise<Array<ReportRow>> {
    if (!itemId) return []
    const trade = await this.trade()
    const live = new Map<string, { number: string; partyId: string }>([
      ...trade.invoices.map(
        (row) =>
          [
            row.id,
            { number: row.invoiceNumber, partyId: row.customerId },
          ] as const,
      ),
      ...trade.bills.map(
        (row) =>
          [
            row.id,
            { number: row.supplierBillNumber, partyId: row.supplierId },
          ] as const,
      ),
    ])
    const noteByReturn = new Map(
      trade.notes.flatMap((note) => {
        const match = trade.returnsByNote.get(note.id)
        return match ? [[match.id, note] as const] : []
      }),
    )
    let closing = ZERO
    const unmade = new Set(
      trade.movements
        .filter((row) => row.referenceType === 'manufacture_cancel')
        .map((row) => row.referenceId),
    )
    return trade.movements
      .filter((row) => row.itemId === itemId)
      .filter((row) => {
        if (row.referenceType.endsWith('_cancel')) return false
        if (
          row.referenceType === 'manufacture' &&
          unmade.has(row.referenceId)
        ) {
          return false
        }
        return row.referenceType === 'sales_invoice' ||
          row.referenceType === 'purchase_bill'
          ? live.has(row.referenceId)
          : true
      })
      .sort(
        (a, b) =>
          (a.occurredOn < b.occurredOn
            ? -1
            : a.occurredOn > b.occurredOn
              ? 1
              : 0) ||
          a.createdAt.getTime() - b.createdAt.getTime() ||
          (a.id < b.id ? -1 : 1),
      )
      .map((row) => {
        const isIn = row.direction === 'in'
        closing = isIn
          ? closing.plus(row.quantity)
          : closing.minus(row.quantity)
        const note = noteByReturn.get(row.referenceId)
        const document = live.get(row.referenceId)
        const partyId = note?.partyId ?? document?.partyId ?? null
        return {
          id: row.id,
          docId: note
            ? note.referenceDocumentId
            : document
              ? row.referenceId
              : null,
          kind: movementKind(row),
          date: row.occurredOn,
          createdAt: String(row.createdAt.getTime()),
          number:
            row.referenceType === 'manufacture'
              ? row.referenceId
              : (note?.noteNumber ?? document?.number ?? ''),
          partyId,
          partyName: partyId ? trade.partyName(partyId) : '',
          quantityIn: isIn ? text(row.quantity) : '0',
          quantityOut: isIn ? '0' : text(row.quantity),
          closing: closing.toFixed(),
          value: text(row.value),
        }
      })
  }

  async balances(): Promise<Array<ReportRow>> {
    const { parties, vouchers, openingBalances } = this.repositories
    const [trade, partyList, voucherList, openings] = await Promise.all([
      this.trade(),
      parties.listByCompanyId(this.companyId),
      vouchers.listByCompanyId(this.companyId),
      openingBalances.listByCompanyId(this.companyId),
    ])
    const net = new Map<string, Decimal>()
    const add = (partyId: string, amount: Decimal) =>
      net.set(partyId, (net.get(partyId) ?? ZERO).plus(amount))
    const live = voucherList.filter((row) => row.status !== 'cancelled')
    const paidById = groupBy(
      live.flatMap((voucher) => voucher.allocations),
      (row) => row.documentId,
    )
    const notesById = groupBy(
      trade.notes,
      (note) => note.referenceDocumentId ?? '',
    )
    /**
     * Money settled without a voucher: a cash sale, or a receipt from before
     * vouchers. Everything else is counted from its own document.
     */
    const settled = (document: {
      id: string
      totalAmount: string
      outstandingAmount: string
      cash: boolean
    }) =>
      document.cash
        ? dec(document.totalAmount)
        : Decimal.max(
            0,
            dec(document.totalAmount)
              .minus(document.outstandingAmount)
              .minus(sum(paidById.get(document.id) ?? [], (row) => row.amount))
              .minus(
                sum(notesById.get(document.id) ?? [], (row) => row.totalAmount),
              ),
          )
    for (const row of trade.invoices) {
      const cash = row.paymentMode === 'cash'
      add(row.customerId, dec(row.totalAmount).minus(settled({ ...row, cash })))
    }
    for (const row of trade.bills) {
      add(
        row.supplierId,
        settled({ ...row, cash: false }).minus(row.totalAmount),
      )
    }
    for (const note of trade.notes) {
      const amount = dec(note.totalAmount)
      add(note.partyId, note.noteType === 'credit' ? amount.neg() : amount)
    }
    for (const voucher of live) {
      const amount = dec(voucher.amount)
      add(voucher.partyId, voucher.kind === 'receipt' ? amount.neg() : amount)
    }
    for (const opening of openings) {
      const amount = dec(opening.amount)
      add(
        opening.partyId,
        opening.side === 'receivable' ? amount : amount.neg(),
      )
    }
    return partyList.map((party) => {
      const amount = net.get(party.id) ?? ZERO
      return {
        id: party.id,
        partyId: party.id,
        partyName: party.name,
        phone: party.contactPhone ?? null,
        kind: amount.isZero() ? 'settled' : amount.gt(0) ? 'get' : 'give',
        receivable: amount.gt(0) ? amount.toFixed() : '0',
        payable: amount.lt(0) ? amount.neg().toFixed() : '0',
        creditLimit: party.creditLimit || null,
      }
    })
  }

  async orders(): Promise<Array<ReportRow>> {
    const { salesDocuments, purchaseOrders, parties } = this.repositories
    const [sales, purchases, partyList] = await Promise.all([
      salesDocuments.listByCompanyId(this.companyId),
      purchaseOrders.listByCompanyId(this.companyId),
      parties.listByCompanyId(this.companyId),
    ])
    const names = new Map(partyList.map((party) => [party.id, party.name]))
    const order = (
      kind: string,
      row: {
        id: string
        createdAt: Date
        totalAmount: string
        lines: Array<unknown>
      },
      date: string,
      number: string,
      partyId: string,
    ): ReportRow => ({
      id: row.id,
      docId: row.id,
      kind,
      date,
      createdAt: String(row.createdAt.getTime()),
      number,
      partyId,
      partyName: names.get(partyId) ?? '',
      items: String(row.lines.length),
      amount: text(row.totalAmount),
    })
    return [
      ...sales
        .filter(
          (row) => row.documentType === 'sales_order' && row.status === 'open',
        )
        .map((row) =>
          order(
            'sales_order',
            row,
            row.documentDate,
            row.documentNumber,
            row.customerId,
          ),
        ),
      ...purchases
        .filter((row) => row.status === 'open')
        .map((row) =>
          order(
            'purchase_order',
            row,
            row.orderDate,
            row.orderNumber,
            row.supplierId,
          ),
        ),
    ]
  }
}

function movementKind(row: StockMovementRecord) {
  switch (row.referenceType) {
    case 'sales_invoice':
      return 'sale'
    case 'sales_return':
      return 'sale_return'
    case 'purchase_bill':
      return 'purchase'
    case 'purchase_return':
      return 'purchase_return'
    case 'grn':
      return 'goods_received'
  }
  if (row.movementType === 'opening') return 'opening'
  return row.movementType.startsWith('transfer')
    ? 'stock_transfer'
    : 'stock_adjustment'
}

export class InMemoryReportRepository implements ReportRepository {
  constructor(private readonly repositories: ReportRepositories) {}

  run(query: ReportQuery) {
    const rows = new SourceRows(this.repositories, query.companyId)
    const read = (source: ReportSource) => {
      if (source === 'cash') return rows.cash(query.accountId)
      if (source === 'movements') return rows.movements(query.itemId)
      return rows[source]()
    }
    return runReportInMemory(read, query)
  }
}
