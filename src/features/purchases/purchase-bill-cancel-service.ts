import {
  assertBatchesUnsold,
  splitAcrossBatches,
} from '#/features/inventory/batch-stock.ts'
import { baseQuantity } from '#/features/inventory/unit-conversion.ts'
import Decimal from 'decimal.js'

import { postLedgerEntry } from '#/features/accounting/posting-engine.ts'
import { reversePurchaseSummary } from '#/features/dashboard/dashboard-summary-service.ts'
import { removeBoughtHandsets } from '#/features/inventory/item-unit-service.ts'
import {
  InsufficientStockError,
  recordStockMovements,
} from '#/features/inventory/stock-movement-service.ts'
import { DomainError } from '#/lib/domain-error.ts'

import { purchaseValue } from '#/features/purchases/purchase-bill-service.ts'

import type { DashboardSummaryRepository } from '#/features/dashboard/dashboard-summary-service.ts'
import type {
  PurchaseBillDependencies,
  PurchaseBillRecord,
} from '#/features/purchases/purchase-bill-service.ts'
import type { CreditDebitNoteRepository } from '#/features/returns/credit-debit-note-service.ts'

export class BillNotCancellableError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'BillNotCancellableError'
  }
}

export type CancelPurchaseBillDependencies = PurchaseBillDependencies & {
  creditDebitNotes: Pick<CreditDebitNoteRepository, 'listByReference'>
  dashboard: DashboardSummaryRepository
}

export type CancelPurchaseBillInput = {
  companyId: string
  billId: string
  purchaseAccountId: string
  stockAccountId: string
}

/**
 * Cancels a purchase bill: its ledger entry is reversed and its goods leave
 * stock. Editing passes `postReplacement`, which runs before the old goods
 * leave, so a bill can be corrected after part of its goods are sold.
 */
export async function cancelPurchaseBill<T = undefined>(
  deps: CancelPurchaseBillDependencies,
  input: CancelPurchaseBillInput,
  postReplacement?: () => Promise<T>,
): Promise<{ cancelled: PurchaseBillRecord; replacement: T | undefined }> {
  const { companyId } = input
  const bill = deps.bills.lockById
    ? await deps.bills.lockById(input.billId)
    : await deps.bills.findById(input.billId)
  if (!bill || bill.companyId !== companyId) {
    throw new BillNotCancellableError('Purchase bill not found.')
  }
  const number = bill.supplierBillNumber
  if (bill.status === 'cancelled') {
    throw new BillNotCancellableError(
      `Purchase bill ${number} is already cancelled.`,
    )
  }
  const action = postReplacement ? 'edited' : 'cancelled'

  // Money or goods recorded against it would point at a cancelled bill.
  const note = (
    await deps.creditDebitNotes.listByReference(companyId, bill.id)
  ).at(0)
  if (note) {
    throw new BillNotCancellableError(
      `This bill has a return (debit note ${note.noteNumber}) against it, so it cannot be ${action}.`,
    )
  }
  if (!new Decimal(bill.outstandingAmount).eq(bill.totalAmount)) {
    throw new BillNotCancellableError(
      `This bill has a payment against it. Cancel the payment first, then the bill can be ${action}.`,
    )
  }

  const originalEntry = deps.posting.findById
    ? await deps.posting.findById(bill.ledgerEntryId)
    : (await deps.posting.listByCompanyId(companyId)).find(
        (entry) => entry.id === bill.ledgerEntryId,
      )
  if (!originalEntry) {
    throw new Error(`Ledger entry not found for purchase bill ${number}`)
  }

  const bought = await deps.stock.listByReference(
    companyId,
    'purchase_bill',
    bill.id,
  )
  const itemNames = new Map<string, string>()
  for (const line of bill.lines) {
    if (itemNames.has(line.itemId)) continue
    const item = await deps.items?.findById(line.itemId)
    itemNames.set(line.itemId, item?.name ?? line.description)
    // A scanned bill or one from a goods receipt never moved stock itself, so
    // posting its lines again would count the goods twice.
    if (postReplacement && item?.tracksInventory && bought.length === 0) {
      throw new BillNotCancellableError(
        'This bill did not add its goods to stock, so it cannot be edited. Cancel it and enter it again.',
      )
    }
  }

  await removeBoughtHandsets(deps.units, companyId, bill.id)
  const cancelled = await deps.bills.save({
    ...bill,
    status: 'cancelled',
    outstandingAmount: '0.00',
  })
  const replacement = await postReplacement?.()

  let removed
  try {
    await assertBatchesUnsold(deps.stock, companyId, bought, itemNames)
    removed = await recordStockMovements(
      deps.stock,
      deps.stock,
      await splitAcrossBatches(
        deps.stock,
        companyId,
        bought.map((movement) => ({
          companyId,
          itemId: movement.itemId,
          itemName: itemNames.get(movement.itemId),
          movementType: 'purchase_return_out',
          quantity: movement.quantity,
          unit: movement.unit,
          referenceType: 'purchase_bill_cancel',
          referenceId: bill.id,
          occurredOn: bill.billDate,
          godownName: movement.godownName,
          batchNo: movement.batchNo,
          expiryDate: movement.expiryDate,
        })),
        { blankFirst: true },
      ),
    )
  } catch (error) {
    if (!(error instanceof InsufficientStockError)) throw error
    throw new BillNotCancellableError(
      postReplacement
        ? 'Some goods on this bill are already sold or used. Keep at least that quantity on the bill.'
        : 'Some goods on this bill are already sold or used, so it cannot be cancelled. Edit the bill or record a purchase return.',
    )
  }

  // A handset numbered after billing is not tied to the bill, so it would
  // stay on the shelf list with no stock behind it.
  for (const itemId of new Set(bought.map((movement) => movement.itemId))) {
    const item = await deps.items?.findById(itemId)
    if (!item?.tracksImei || !deps.units) continue
    const onShelf = (await deps.units.listByCompanyId(companyId)).filter(
      (unit) => unit.itemId === itemId && unit.status === 'in_stock',
    ).length
    if (
      new Decimal(onShelf).gt(await deps.stock.getBalance(companyId, itemId))
    ) {
      throw new BillNotCancellableError(
        `IMEI numbers for ${item.name} were added after this bill, so it cannot be ${action}. Record a purchase return instead.`,
      )
    }
  }

  // Goods leave at today's average cost. The gap to what the bill put in goes
  // to purchases, so the stock ledger always equals the value of the stock.
  const total = (movements: Array<{ value?: string }>) =>
    movements.reduce(
      (sum, movement) => sum.plus(movement.value ?? 0),
      new Decimal(0),
    )
  const gap = total(bought).minus(total(removed))
  const amount = gap.abs().toFixed(2)
  await postLedgerEntry(deps.posting, {
    companyId,
    entryDate: bill.billDate,
    narration: `Cancellation of purchase bill ${number}`,
    voucherType: 'purchase',
    lines: [
      ...originalEntry.lines.map((line) => ({
        ledgerAccountId: line.ledgerAccountId,
        debit: line.credit,
        credit: line.debit,
      })),
      ...(gap.isZero()
        ? []
        : [
            {
              ledgerAccountId: gap.gt(0)
                ? input.stockAccountId
                : input.purchaseAccountId,
              debit: amount,
              credit: '0.00',
            },
            {
              ledgerAccountId: gap.gt(0)
                ? input.purchaseAccountId
                : input.stockAccountId,
              debit: '0.00',
              credit: amount,
            },
          ]),
    ],
  })

  await reversePurchaseSummary(deps.dashboard, {
    companyId,
    summaryDate: bill.billDate,
    purchaseAmount: purchaseValue(bill),
    payableAmount: bill.outstandingAmount,
    stockInQuantity: bill.lines
      .reduce((sum, line) => sum.plus(baseQuantity(line)), new Decimal(0))
      .toFixed(0),
  })

  return { cancelled, replacement }
}
