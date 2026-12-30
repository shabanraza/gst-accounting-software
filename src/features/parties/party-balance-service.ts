import Decimal from 'decimal.js'

import { paidWithoutVoucher } from '#/features/parties/party-statement-service.ts'

import type { PartyStatementDependencies } from '#/features/parties/party-statement-service.ts'
import type { PartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'

export type PartyBalance = {
  partyId: string
  /** Above zero the party owes the business; below zero the business owes them. */
  balance: string
}

export type PartyBalanceDependencies = Pick<
  PartyStatementDependencies,
  'invoices' | 'bills' | 'notes' | 'vouchers'
> & {
  parties: Pick<PartyRepository, 'listByCompanyId'>
  openingBalances: Pick<PartyOpeningBalanceRepository, 'listByCompanyId'>
}

/**
 * What every party owes or is owed today. Equal to the closing balance of
 * each party's statement: documents less vouchers, less money settled at the
 * sale or before vouchers existed.
 */
export async function buildPartyBalances(
  deps: PartyBalanceDependencies,
  companyId: string,
): Promise<Array<PartyBalance>> {
  const withoutLines = { includeLines: false }
  const [parties, invoices, bills, notes, vouchers, openings] =
    await Promise.all([
      deps.parties.listByCompanyId(companyId),
      deps.invoices.listByCompanyId(companyId, withoutLines),
      deps.bills.listByCompanyId(companyId, withoutLines),
      deps.notes.listByCompanyId(companyId),
      deps.vouchers.listByCompanyId(companyId),
      deps.openingBalances.listByCompanyId(companyId),
    ])

  const totals = new Map(
    parties.map((party) => [party.id, new Decimal(0)] as const),
  )
  const add = (partyId: string, amount: Decimal) =>
    totals.set(partyId, (totals.get(partyId) ?? new Decimal(0)).plus(amount))

  const allocated = new Map<string, Decimal>()
  for (const voucher of vouchers) {
    if (voucher.status !== 'posted') continue
    const amount = new Decimal(voucher.amount)
    add(voucher.partyId, voucher.kind === 'receipt' ? amount.negated() : amount)
    for (const { documentId, amount: part } of voucher.allocations) {
      allocated.set(
        documentId,
        (allocated.get(documentId) ?? new Decimal(0)).plus(part),
      )
    }
  }

  const returned = new Map<string, Decimal>()
  for (const note of notes) {
    const amount = new Decimal(note.totalAmount)
    add(note.partyId, note.noteType === 'credit' ? amount.negated() : amount)
    if (note.referenceDocumentId) {
      returned.set(
        note.referenceDocumentId,
        (returned.get(note.referenceDocumentId) ?? new Decimal(0)).plus(amount),
      )
    }
  }

  /** Total less what was paid without a voucher. */
  const owedOn = (
    document: { id: string; totalAmount: string; outstandingAmount: string },
    isCashSale: boolean,
  ) => {
    const total = new Decimal(document.totalAmount)
    return total.minus(
      paidWithoutVoucher({
        total,
        outstanding: new Decimal(document.outstandingAmount),
        allocated: allocated.get(document.id) ?? new Decimal(0),
        returned: returned.get(document.id) ?? new Decimal(0),
        isCashSale,
      }),
    )
  }

  for (const invoice of invoices) {
    if (invoice.status === 'cancelled') continue
    add(invoice.customerId, owedOn(invoice, invoice.paymentMode === 'cash'))
  }
  for (const bill of bills) {
    if (bill.status === 'cancelled') continue
    add(bill.supplierId, owedOn(bill, false).negated())
  }
  for (const opening of openings) {
    const amount = new Decimal(opening.amount)
    add(
      opening.partyId,
      opening.side === 'receivable' ? amount : amount.negated(),
    )
  }

  return [...totals].map(([partyId, balance]) => ({
    partyId,
    balance: balance.toFixed(2),
  }))
}
