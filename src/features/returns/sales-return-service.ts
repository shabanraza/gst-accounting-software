import { returnBatch } from '#/features/inventory/batch-stock.ts'
import Decimal from 'decimal.js'

import { inBaseUnit, stockUnit } from '#/features/inventory/unit-conversion.ts'

import { returnHandsetsFromCustomer } from '#/features/inventory/item-unit-service.ts'
import type { ItemUnitRepository } from '#/features/inventory/item-unit-service.ts'
import type { ItemRepository } from '#/features/inventory/item-service.ts'
import { postLedgerEntry } from '#/features/accounting/posting-engine.ts'
import {
  InvalidReturnError,
  allocateNoteNumber,
  applyNoteToDocument,
  assertBatchReturnable,
  fitReturnToDocument,
  priceReturnLine,
  recordCreditDebitNote,
  returnUnitFactor,
} from '#/features/returns/credit-debit-note-service.ts'
import { recordStockMovement } from '#/features/inventory/stock-movement-service.ts'

import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type {
  StockBalanceRepository,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'
import type {
  CreditDebitNoteRepository,
  NoteNumberDependencies,
} from '#/features/returns/credit-debit-note-service.ts'
import type { SalesInvoiceRepository } from '#/features/sales/sales-invoice-service.ts'

export type ReturnLineInput = {
  /** Which batch came back, when the document had more than one. */
  batchNo?: string
  itemId: string
  description: string
  quantity: string
  unit: string
  rate: string
  gstRate: string
  /** The handsets coming back, for an IMEI-tracked item. */
  imeis?: Array<{ imei1: string; imei2?: string }>
}

export type PostSalesReturnInput = {
  companyId: string
  companyStateCode: string
  customerId: string
  customerStateCode: string
  salesInvoiceId: string
  returnDate: string
  /** Why the goods came back, in the user's words. */
  reason?: string
  salesAccountId: string
  outputGstAccountId: string
  receivableAccountId: string
  /** With both, returned stock is booked back: Dr stock, Cr COGS. */
  stockAccountId?: string
  cogsAccountId?: string
  lines: Array<ReturnLineInput>
}

export type SalesReturnRecord = {
  id: string
  companyId: string
  salesInvoiceId: string
  returnDate: string
  taxableAmount: string
  totalGstAmount: string
  totalAmount: string
  ledgerEntryId: string
  noteNumber: string
  createdAt: Date
}

export type SalesReturnDependencies = {
  posting: LedgerPostingRepository
  stock: StockMovementRepository & StockBalanceRepository
  notes: CreditDebitNoteRepository
  invoices: SalesInvoiceRepository
  items?: Pick<ItemRepository, 'findById'>
  units?: ItemUnitRepository
} & NoteNumberDependencies

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

function money(value: string) {
  return new Decimal(value)
}

function formatMoney(value: Decimal) {
  return value.toFixed(2)
}

export async function postSalesReturn(
  deps: SalesReturnDependencies,
  input: PostSalesReturnInput,
): Promise<SalesReturnRecord> {
  const invoice = deps.invoices.lockById
    ? await deps.invoices.lockById(input.salesInvoiceId)
    : await deps.invoices.findById(input.salesInvoiceId)
  if (
    !invoice ||
    invoice.companyId !== input.companyId ||
    invoice.customerId !== input.customerId
  ) {
    throw new InvalidReturnError('Sales invoice not found')
  }
  if (invoice.status === 'cancelled') {
    throw new InvalidReturnError('A cancelled invoice cannot be returned')
  }

  // How much of the tax goes back is a matter for the books of both sides.
  if (Number(invoice.tcsAmount ?? 0) > 0) {
    throw new InvalidReturnError(
      'This invoice has TCS, so a return cannot be recorded against it. Edit or cancel the invoice instead.',
    )
  }

  // Reserve the note number first so a missing financial year stops the
  // return before any stock or ledger posting.
  const noteNumber = await allocateNoteNumber(deps, {
    companyId: input.companyId,
    noteType: 'credit',
    noteDate: input.returnDate,
  })

  let taxableTotal = new Decimal(0)
  let gstTotal = new Decimal(0)

  await assertBatchReturnable(
    deps,
    input.companyId,
    'sales_return',
    invoice,
    input.lines,
  )

  for (const line of input.lines) {
    const gst = priceReturnLine(invoice, line, {
      companyStateCode: input.companyStateCode,
      partyStateCode: input.customerStateCode,
    })
    taxableTotal = taxableTotal.plus(money(gst.taxableAmount))
    gstTotal = gstTotal.plus(money(gst.totalGstAmount))
  }

  const fitted = await fitReturnToDocument(deps.notes, {
    companyId: input.companyId,
    document: invoice,
    taxableTotal,
    gstTotal,
  })
  taxableTotal = fitted.taxableTotal
  gstTotal = fitted.gstTotal
  const totalAmount = taxableTotal.plus(gstTotal)
  const amountDue = await applyNoteToDocument(deps.notes, {
    companyId: input.companyId,
    document: invoice,
    noteAmount: formatMoney(totalAmount),
    documentLabel: 'invoice',
  })
  const returnId = crypto.randomUUID()

  for (const line of input.lines) {
    const item = await deps.items?.findById(line.itemId)
    if (!item || item.companyId !== input.companyId) continue
    // An invoice from before tracking sold no recorded handset.
    const soldUnnumbered = !invoice.lines.some(
      (sold) => sold.itemId === line.itemId && sold.imeis?.length,
    )
    if (soldUnnumbered && !line.imeis?.length) continue
    await returnHandsetsFromCustomer(deps.units, item, {
      quantity: line.quantity,
      unit: line.unit,
      imeis: line.imeis,
      salesInvoiceId: input.salesInvoiceId,
    })
  }

  // Returned goods come back at the unit cost the invoice took them out at;
  // a sale with no recorded cost (before values were tracked) uses the average.
  const saleMovements = await deps.stock.listByReference(
    input.companyId,
    'sales_invoice',
    input.salesInvoiceId,
  )
  let returnedCost = new Decimal(0)
  for (const line of input.lines) {
    const sold = saleMovements.find(
      (movement) =>
        movement.itemId === line.itemId &&
        (line.batchNo === undefined ||
          (movement.batchNo ?? '') === line.batchNo),
    )
    const item = await deps.items?.findById(line.itemId)
    const unitFactor = returnUnitFactor(invoice, line)
    const quantity = inBaseUnit(line.quantity, unitFactor)
    const batch = returnBatch(invoice.lines, line)
    const movement = await recordStockMovement(deps.stock, deps.stock, {
      ...batch,
      companyId: input.companyId,
      itemId: line.itemId,
      itemName: line.description,
      movementType: 'sales_return_in',
      quantity: quantity,
      unit: stockUnit(item, { unit: line.unit, unitFactor }),
      referenceType: 'sales_return',
      referenceId: returnId,
      occurredOn: input.returnDate,
      value:
        sold && money(sold.value).gt(0)
          ? formatMoney(money(sold.value).mul(quantity).div(sold.quantity))
          : undefined,
    })
    returnedCost = returnedCost.plus(money(movement.value))
  }

  const costLines =
    input.stockAccountId && input.cogsAccountId && returnedCost.gt(0)
      ? [
          {
            ledgerAccountId: input.stockAccountId,
            debit: formatMoney(returnedCost),
            credit: '0.00',
          },
          {
            ledgerAccountId: input.cogsAccountId,
            debit: '0.00',
            credit: formatMoney(returnedCost),
          },
        ]
      : []

  const ledgerEntry = await postLedgerEntry(deps.posting, {
    companyId: input.companyId,
    entryDate: input.returnDate,
    narration: `Sales return for invoice ${input.salesInvoiceId}`,
    voucherType: 'journal',
    lines: [
      ...costLines,
      {
        ledgerAccountId: input.salesAccountId,
        debit: formatMoney(taxableTotal),
        credit: '0.00',
      },
      ...(gstTotal.isZero()
        ? []
        : [
            {
              ledgerAccountId: input.outputGstAccountId,
              debit: formatMoney(gstTotal),
              credit: '0.00',
            },
          ]),
      {
        ledgerAccountId: input.receivableAccountId,
        debit: '0.00',
        credit: formatMoney(totalAmount),
      },
    ],
  })

  const note = await recordCreditDebitNote(deps.notes, {
    companyId: input.companyId,
    noteType: 'credit',
    noteNumber,
    noteDate: input.returnDate,
    partyId: input.customerId,
    referenceDocumentId: input.salesInvoiceId,
    taxableAmount: formatMoney(taxableTotal),
    totalGstAmount: formatMoney(gstTotal),
    totalAmount: formatMoney(totalAmount),
    ledgerEntryId: ledgerEntry.id,
    narration:
      input.reason?.trim() ||
      `Sales return for invoice ${input.salesInvoiceId}`,
  })
  await deps.invoices.save({ ...invoice, ...amountDue })

  return {
    id: returnId,
    companyId: input.companyId,
    salesInvoiceId: input.salesInvoiceId,
    returnDate: input.returnDate,
    taxableAmount: formatMoney(taxableTotal),
    totalGstAmount: formatMoney(gstTotal),
    totalAmount: formatMoney(totalAmount),
    ledgerEntryId: ledgerEntry.id,
    noteNumber: note.noteNumber,
    createdAt: new Date(),
  }
}
