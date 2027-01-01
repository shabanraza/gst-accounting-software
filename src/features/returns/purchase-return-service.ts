import {
  assertBatchesUnsold,
  returnBatch,
  splitAcrossBatches,
} from '#/features/inventory/batch-stock.ts'
import Decimal from 'decimal.js'

import { inBaseUnit, stockUnit } from '#/features/inventory/unit-conversion.ts'

import {
  namesEveryHandset,
  returnHandsetsToSupplier,
} from '#/features/inventory/item-unit-service.ts'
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
import { recordStockMovements } from '#/features/inventory/stock-movement-service.ts'

import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type {
  StockBalanceRepository,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'
import type {
  CreditDebitNoteRepository,
  NoteNumberDependencies,
} from '#/features/returns/credit-debit-note-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import type { ReturnLineInput } from '#/features/returns/sales-return-service.ts'

export type PostPurchaseReturnInput = {
  companyId: string
  companyStateCode: string
  supplierId: string
  supplierStateCode: string
  purchaseBillId: string
  returnDate: string
  /** Why the goods came back, in the user's words. */
  reason?: string
  purchaseAccountId: string
  inputGstAccountId: string
  payableAccountId: string
  /**
   * With it, returned stock leaves the books at moving-average cost and the
   * gap to the return value goes to purchases.
   */
  stockAccountId?: string
  /** "GST Payable (Reverse Charge)" ledger; required for a reverse charge bill. */
  reverseChargeAccountId?: string
  lines: Array<ReturnLineInput>
}

export type PurchaseReturnRecord = {
  id: string
  companyId: string
  purchaseBillId: string
  returnDate: string
  taxableAmount: string
  totalGstAmount: string
  totalAmount: string
  ledgerEntryId: string
  noteNumber: string
  createdAt: Date
}

export type PurchaseReturnDependencies = {
  posting: LedgerPostingRepository
  stock: StockMovementRepository & StockBalanceRepository
  notes: CreditDebitNoteRepository
  bills: PurchaseBillRepository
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

export async function postPurchaseReturn(
  deps: PurchaseReturnDependencies,
  input: PostPurchaseReturnInput,
): Promise<PurchaseReturnRecord> {
  const bill = deps.bills.lockById
    ? await deps.bills.lockById(input.purchaseBillId)
    : await deps.bills.findById(input.purchaseBillId)
  if (
    !bill ||
    bill.companyId !== input.companyId ||
    bill.status === 'cancelled' ||
    bill.supplierId !== input.supplierId
  ) {
    throw new InvalidReturnError('Purchase bill not found')
  }
  const reverseCharge = bill.reverseCharge
  if (reverseCharge && !input.reverseChargeAccountId) {
    throw new InvalidReturnError(
      'The GST Payable (Reverse Charge) ledger is missing.',
    )
  }

  // How much of the tax goes back is a matter for the books of both sides.
  if (Number(bill.tdsAmount ?? 0) > 0) {
    throw new InvalidReturnError(
      'This bill has TDS, so a return cannot be recorded against it. Edit or cancel the bill instead.',
    )
  }

  // Reserve the note number first so a missing financial year stops the
  // return before any stock or ledger posting.
  const noteNumber = await allocateNoteNumber(deps, {
    companyId: input.companyId,
    noteType: 'debit',
    noteDate: input.returnDate,
  })

  let taxableTotal = new Decimal(0)
  let gstTotal = new Decimal(0)

  await assertBatchReturnable(
    deps,
    input.companyId,
    'purchase_return',
    bill,
    input.lines,
  )

  for (const line of input.lines) {
    const gst = priceReturnLine(bill, line, {
      companyStateCode: input.companyStateCode,
      partyStateCode: input.supplierStateCode,
    })
    taxableTotal = taxableTotal.plus(money(gst.taxableAmount))
    gstTotal = gstTotal.plus(money(gst.totalGstAmount))
  }

  const fitted = await fitReturnToDocument(deps.notes, {
    companyId: input.companyId,
    document: bill,
    taxableTotal,
    gstTotal,
  })
  taxableTotal = fitted.taxableTotal
  gstTotal = fitted.gstTotal
  // Under reverse charge the supplier never charged the GST, so the note
  // takes back only the value; the GST reverses our own liability below.
  const totalAmount = reverseCharge ? taxableTotal : taxableTotal.plus(gstTotal)
  const amountDue = await applyNoteToDocument(deps.notes, {
    companyId: input.companyId,
    document: bill,
    noteAmount: formatMoney(totalAmount),
    documentLabel: 'bill',
  })
  const returnId = crypto.randomUUID()

  for (const line of input.lines) {
    const item = await deps.items?.findById(line.itemId)
    if (!item || item.companyId !== input.companyId) continue
    await returnHandsetsToSupplier(deps.units, item, {
      quantity: line.quantity,
      unit: line.unit,
      imeis: line.imeis,
      purchaseBillId: input.purchaseBillId,
      billNamesHandsets: bill.lines
        .filter((bought) => bought.itemId === line.itemId)
        .every(namesEveryHandset),
    })
  }

  let returnedCost = new Decimal(0)
  for (const line of input.lines) {
    const item = await deps.items?.findById(line.itemId)
    const unitFactor = returnUnitFactor(bill, line)
    const batch = returnBatch(bill.lines, line)
    if (batch.batchNo) {
      await assertBatchesUnsold(
        deps.stock,
        input.companyId,
        [
          {
            ...batch,
            itemId: line.itemId,
            quantity: inBaseUnit(line.quantity, unitFactor),
          },
        ],
        new Map([[line.itemId, line.description]]),
      )
    }
    const movements = await recordStockMovements(
      deps.stock,
      deps.stock,
      await splitAcrossBatches(
        deps.stock,
        input.companyId,
        [
          {
            ...batch,
            companyId: input.companyId,
            itemId: line.itemId,
            itemName: line.description,
            movementType: 'purchase_return_out' as const,
            quantity: inBaseUnit(line.quantity, unitFactor),
            unit: stockUnit(item, { unit: line.unit, unitFactor }),
            referenceType: 'purchase_return',
            referenceId: returnId,
            occurredOn: input.returnDate,
          },
        ],
        { blankFirst: true },
      ),
    )
    for (const movement of movements) {
      returnedCost = returnedCost.plus(money(movement.value))
    }
  }

  const stockCredit = input.stockAccountId ? returnedCost : new Decimal(0)
  const purchaseCredit = taxableTotal.minus(stockCredit)
  const ledgerLines = [
    {
      ledgerAccountId: input.payableAccountId,
      debit: formatMoney(totalAmount),
      credit: '0.00',
    },
    {
      ledgerAccountId: input.stockAccountId ?? input.purchaseAccountId,
      debit: '0.00',
      credit: formatMoney(stockCredit),
    },
    {
      ledgerAccountId: input.purchaseAccountId,
      debit: purchaseCredit.isNegative()
        ? formatMoney(purchaseCredit.negated())
        : '0.00',
      credit: purchaseCredit.isNegative()
        ? '0.00'
        : formatMoney(purchaseCredit),
    },
    {
      ledgerAccountId: input.inputGstAccountId,
      debit: '0.00',
      credit: formatMoney(gstTotal),
    },
    ...(reverseCharge && input.reverseChargeAccountId
      ? [
          {
            ledgerAccountId: input.reverseChargeAccountId,
            debit: formatMoney(gstTotal),
            credit: '0.00',
          },
        ]
      : []),
  ]

  const ledgerEntry = await postLedgerEntry(deps.posting, {
    companyId: input.companyId,
    entryDate: input.returnDate,
    narration: `Purchase return for bill ${input.purchaseBillId}`,
    voucherType: 'journal',
    lines: ledgerLines.filter(
      (line) => !money(line.debit).isZero() || !money(line.credit).isZero(),
    ),
  })

  const note = await recordCreditDebitNote(deps.notes, {
    companyId: input.companyId,
    noteType: 'debit',
    noteNumber,
    noteDate: input.returnDate,
    partyId: input.supplierId,
    referenceDocumentId: input.purchaseBillId,
    taxableAmount: formatMoney(taxableTotal),
    totalGstAmount: formatMoney(gstTotal),
    totalAmount: formatMoney(totalAmount),
    ledgerEntryId: ledgerEntry.id,
    narration:
      input.reason?.trim() ||
      `Purchase return for bill ${input.purchaseBillId}`,
  })
  await deps.bills.save({ ...bill, ...amountDue })

  return {
    id: returnId,
    companyId: input.companyId,
    purchaseBillId: input.purchaseBillId,
    returnDate: input.returnDate,
    taxableAmount: formatMoney(taxableTotal),
    totalGstAmount: formatMoney(gstTotal),
    totalAmount: formatMoney(totalAmount),
    ledgerEntryId: ledgerEntry.id,
    noteNumber: note.noteNumber,
    createdAt: new Date(),
  }
}
