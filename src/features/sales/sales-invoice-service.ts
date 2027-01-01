import {
  allocateBatches,
  batchStock,
  takeFromBatch,
} from '#/features/inventory/batch-stock.ts'
import { DomainError } from '#/lib/domain-error.ts'
import {
  billLineExtras,
  suppliedQuantity,
} from '#/features/documents/bill-line-extras.ts'
import {
  baseQuantity,
  stockUnit,
  unitFactorFor,
} from '#/features/inventory/unit-conversion.ts'
import type { BillLineExtras } from '#/features/documents/bill-line-extras.ts'
import { cancelPaymentVoucher } from '#/features/payments/payment-voucher-service.ts'
import {
  activeSalePayments,
  hasLaterSettlement,
  resolveSalePayments,
  sumSalePayments,
} from '#/features/sales/sale-payments.ts'
import type {
  SalePaymentInput,
  SalePaymentRecord,
} from '#/features/sales/sale-payments.ts'
import type { PaymentVoucherRepository } from '#/features/payments/payment-voucher-service.ts'
import type { PartyOpeningBalanceRepository } from '#/features/parties/party-opening-balance-service.ts'
import type { PurchaseBillRepository } from '#/features/purchases/purchase-bill-service.ts'
import {
  releaseSoldHandsets,
  sellHandsets,
} from '#/features/inventory/item-unit-service.ts'
import type { CompanySettingsReader } from '#/features/settings/company-settings.ts'
import type {
  ItemPriceQuery,
  ItemPriceRecord,
} from '#/features/accounting/item-price-history.ts'
import type {
  ImeiPair,
  ItemUnitRepository,
} from '#/features/inventory/item-unit-service.ts'
import Decimal from 'decimal.js'
import {
  InvalidWithholdingError,
  computeWithholding,
} from '#/features/tax-withholding/withholding.ts'

import { postLedgerEntry } from '#/features/accounting/posting-engine.ts'
import { isExportSupply } from '#/features/gst/export-supply.ts'
import {
  calculateGst,
  calculateInclusiveGst,
} from '#/features/gst/gst-calculator.ts'
import {
  assertTaxInvoiceCompanyAddress,
  assertTaxInvoicePartyAddress,
  buildInvoicePartySnapshot,
} from '#/features/gst/tax-invoice-compliance.ts'
import { recordStockMovements } from '#/features/inventory/stock-movement-service.ts'

import type { TaxMode } from '#/features/accounting/voucher-math.ts'
import type { DashboardSummaryRepository } from '#/features/dashboard/dashboard-summary-service.ts'
import { reverseSalesSummary } from '#/features/dashboard/dashboard-summary-service.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type {
  RecordStockMovementInput,
  StockBalanceRepository,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'
import type { ItemRepository } from '#/features/inventory/item-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type {
  BillPartyDetails,
  InvoicePartySnapshot,
} from '#/features/gst/tax-invoice-compliance.ts'

import type {
  VoucherListSummary,
  VoucherSummaryOptions,
} from '#/features/documents/voucher-list-summary.ts'
import type { ListQueryOptions } from '#/lib/list-query.ts'
import type { CreditDebitNoteRepository } from '#/features/returns/credit-debit-note-service.ts'
import type { EWayBillRepository } from '#/features/eway-bill/eway-bill-service.ts'

export type PaymentMode = 'credit' | 'cash'
export type PaymentStatus = 'Paid' | 'Part paid' | 'Pending'
export type SalesInvoiceStatus = 'posted' | 'cancelled'

export type SalesInvoiceLineInput = BillLineExtras & {
  itemId: string
  description: string
  quantity: string
  unit: string
  rate: string
  gstRate: string
  discountPercent?: string
  godownName?: string | null
  /** Base units in one `unit`; kept from the saved line when editing. */
  unitFactor?: string
  batchNo?: string
  expiryDate?: string
  /** The handsets sold, by either IMEI, for an IMEI-tracked item. */
  imeis?: Array<ImeiPair> | null
}

export type PostSalesInvoiceInput = BillPartyDetails & {
  /** Batches on the invoice being edited; they may have expired since. */
  keptLines?: Array<SalesInvoiceLineRecord>
  keptTaxMode?: string
  companyId: string
  companyStateCode: string
  companyGstin?: string | null
  companyAddressLine1?: string
  companyAddressLine2?: string
  companyCity?: string
  companyPincode?: string
  customerId: string
  customerStateCode: string
  invoiceNumber: string
  invoiceDate: string
  placeOfSupply?: string
  reverseCharge?: boolean
  paymentMode: PaymentMode
  /**
   * Money received with the bill; anything left is owed by the customer. When
   * given, it decides the payment mode. `postSalesInvoiceWithEffects` posts
   * the receipts.
   */
  payments?: Array<SalePaymentInput>
  taxMode?: TaxMode
  narration?: string
  freight?: string
  packing?: string
  roundOff?: string
  billDiscount?: string
  /** TCS percent typed by the user, charged on the bill including GST. */
  tcsRate?: string
  /** "TCS Payable" ledger; required with a rate. */
  tcsAccountId?: string
  salesperson?: string
  godownName?: string | null
  dueDate?: string
  poReference?: string
  transportMode?: string
  vehicleNo?: string
  lrNumber?: string
  challanRef?: string
  /** Printed on this bill instead of the company's terms. */
  terms?: string
  salesAccountId: string
  outputGstAccountId: string
  receivableAccountId: string
  cashAccountId: string
  cogsAccountId?: string
  stockAccountId?: string
  lines: Array<SalesInvoiceLineInput>
}

export type SalesInvoiceLineRecord = SalesInvoiceLineInput & {
  id: string
  discountPercent: string
  discountAmount: string
  taxableAmount: string
  gstAmount: string
  lineTotal: string
  godownName: string | null
}

export type SalesInvoiceRecord = {
  id: string
  companyId: string
  customerId: string
  invoiceNumber: string
  invoiceDate: string
  placeOfSupply: string
  reverseCharge: boolean
  paymentMode: PaymentMode
  paymentStatus: PaymentStatus
  /** Money taken with the bill, each held by a receipt voucher. */
  payments?: Array<SalePaymentRecord> | null
  taxMode: TaxMode
  narration: string
  freight: string
  packing: string
  roundOff: string
  billDiscount: string
  godownName: string | null
  dueDate: string
  poReference: string
  transportMode: string
  vehicleNo: string
  lrNumber: string
  challanRef: string
  terms?: string
  salesperson?: string
  tcsRate?: string
  /** Included in `totalAmount`. */
  tcsAmount?: string
  status: SalesInvoiceStatus
  taxableAmount: string
  totalGstAmount: string
  totalAmount: string
  outstandingAmount: string
  ledgerEntryId: string
  lines: Array<SalesInvoiceLineRecord>
  createdAt: Date
} & InvoicePartySnapshot

export interface SalesInvoiceRepository {
  create: (invoice: SalesInvoiceRecord) => Promise<SalesInvoiceRecord>
  findById: (id: string) => Promise<SalesInvoiceRecord | null>
  /** The invoice of the company with exactly this number, if any. */
  findByNumber?: (
    companyId: string,
    invoiceNumber: string,
  ) => Promise<SalesInvoiceRecord | null>
  /** Row-locking read for read-modify-write inside a transaction. */
  lockById?: (id: string) => Promise<SalesInvoiceRecord | null>
  save: (invoice: SalesInvoiceRecord) => Promise<SalesInvoiceRecord>
  listByCompanyId: (
    companyId: string,
    options?: ListQueryOptions,
  ) => Promise<Array<SalesInvoiceRecord>>
  /** Totals of all live documents a list filter matches, paging aside. */
  summarizeByCompanyId?: (
    companyId: string,
    options: VoucherSummaryOptions,
  ) => Promise<VoucherListSummary>
  /** Names used on the company's invoices, sorted. */
  listSalespersons?: (companyId: string) => Promise<Array<string>>
  /** Invoices of the company with these ids, with their lines. */
  listByIds?: (
    companyId: string,
    ids: Array<string>,
  ) => Promise<Array<SalesInvoiceRecord>>
  /** The newest prices of one item, cancelled documents left out. */
  listItemPrices?: (
    companyId: string,
    query: ItemPriceQuery,
  ) => Promise<Array<ItemPriceRecord>>
  sumOutstandingByCustomer?: (
    companyId: string,
    customerId: string,
  ) => Promise<string>
}

export type SalesInvoiceDependencies = {
  invoices: SalesInvoiceRepository
  posting: LedgerPostingRepository
  stock: StockMovementRepository & StockBalanceRepository
  items: ItemRepository
  parties: PartyRepository
  units?: ItemUnitRepository
  settings?: CompanySettingsReader
}

export type CancelSalesInvoiceDependencies = SalesInvoiceDependencies & {
  creditDebitNotes: Pick<CreditDebitNoteRepository, 'listByReference'>
  dashboard?: DashboardSummaryRepository
  /** Needed to cancel an invoice that was paid while it was made. */
  bills?: PurchaseBillRepository
  paymentVouchers?: PaymentVoucherRepository
  openingBalances?: PartyOpeningBalanceRepository
}

export type CancelSalesInvoiceInput = {
  companyId: string
  invoiceId: string
}

export class CreditLimitExceededError extends DomainError {
  constructor(customerName: string, limit: string, projected: string) {
    super(
      `Credit limit exceeded for ${customerName}: limit ${limit}, projected outstanding ${projected}`,
    )
    this.name = 'CreditLimitExceededError'
  }
}

export class WalkInCreditError extends DomainError {
  constructor() {
    super(
      'A walk-in customer has to pay in full. Pick or add the customer to keep a balance due.',
    )
    this.name = 'WalkInCreditError'
  }
}

/** Cash for the whole bill is a plain cash sale and needs no receipt. */
function isFullCashSale(
  due: string,
  applied: Array<SalePaymentInput>,
  cashAccountId: string,
) {
  return (
    money(due).isZero() &&
    applied.length > 0 &&
    applied.every(
      (payment) =>
        payment.mode === 'cash' &&
        !payment.reference?.trim() &&
        (payment.accountId ?? cashAccountId) === cashAccountId,
    )
  )
}

async function projectedCustomerOutstanding(
  invoices: SalesInvoiceRepository,
  companyId: string,
  customerId: string,
  additional: Decimal,
) {
  if (invoices.sumOutstandingByCustomer) {
    const current = await invoices.sumOutstandingByCustomer(
      companyId,
      customerId,
    )
    return money(current).plus(additional)
  }

  const existing = await invoices.listByCompanyId(companyId, {
    partyId: customerId,
    includeLines: false,
  })
  const current = existing
    .filter(
      (invoice) =>
        invoice.status !== 'cancelled' && invoice.paymentMode === 'credit',
    )
    .reduce(
      (sum, invoice) => sum.plus(invoice.outstandingAmount),
      new Decimal(0),
    )

  return current.plus(additional)
}

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

function money(value: string) {
  return new Decimal(value || '0')
}

function formatMoney(value: Decimal) {
  return value.toFixed(2)
}

export function cleanSalesperson(value: string | null | undefined) {
  return value?.trim().replace(/\s+/g, ' ') ?? ''
}

/** What was sold: the invoice total without the TCS collected on it. */
export function saleValue(invoice: {
  totalAmount: string
  tcsAmount?: string
}) {
  return formatMoney(money(invoice.totalAmount).minus(invoice.tcsAmount || 0))
}

/** The calendar date in India, where the books are kept. */
const indiaDate = () =>
  new Date(Date.now() + 5.5 * 60 * 60 * 1000).toISOString().slice(0, 10)

/**
 * Shares a line's quantity and amounts across its batches. The last part takes
 * what is left, so the invoice totals stay exactly as priced.
 */
export function splitBatchLine(
  line: SalesInvoiceLineRecord,
  parts: Array<{ batchNo: string; expiryDate: string; quantity: string }>,
): Array<SalesInvoiceLineRecord> {
  if (parts.length === 1) {
    const { batchNo, expiryDate } = parts[0]
    return [{ ...line, batchNo, expiryDate }]
  }
  const total = money(suppliedQuantity(line))
  const amounts = [
    'discountAmount',
    'taxableAmount',
    'gstAmount',
    'lineTotal',
  ] as const
  const used = amounts.map(() => new Decimal(0))
  let billedLeft = money(line.quantity)
  // The last part with paid-for goods takes the remainder; free-only parts
  // carry no amount.
  let paidBefore = new Decimal(0)
  let lastPaid = parts.length - 1
  parts.forEach((part, index) => {
    if (paidBefore.lt(line.quantity)) lastPaid = index
    paidBefore = paidBefore.plus(part.quantity)
  })
  return parts.map((part, index) => {
    const last = index === lastPaid
    // Paid-for goods are counted first, free ones after.
    const billed = Decimal.min(billedLeft, part.quantity)
    billedLeft = billedLeft.minus(billed)
    const free = money(part.quantity).minus(billed)
    const split: SalesInvoiceLineRecord = {
      ...line,
      id: index === 0 ? line.id : crypto.randomUUID(),
      batchNo: part.batchNo,
      expiryDate: part.expiryDate,
      quantity: billed.toString(),
      freeQuantity: free.gt(0) ? free.toString() : '',
    }
    amounts.forEach((field, at) => {
      const share = last
        ? money(line[field]).minus(used[at])
        : billed.isZero()
          ? new Decimal(0)
          : money(
              money(line[field])
                .mul(billed)
                .div(money(line.quantity).gt(0) ? line.quantity : total)
                .toFixed(2),
            )
      used[at] = used[at].plus(share)
      split[field] = formatMoney(share)
    })
    return split
  })
}

export async function postSalesInvoice(
  deps: SalesInvoiceDependencies,
  input: PostSalesInvoiceInput,
): Promise<SalesInvoiceRecord> {
  const taxMode = input.taxMode ?? 'exclusive'
  // An explicitly blank GSTIN means the company is unregistered and must not
  // collect GST; undefined keeps legacy callers on the registered path.
  // Exports are billed without GST (under bond or LUT).
  const isExport = isExportSupply(
    input.placeOfSupply ?? input.customerStateCode,
  )
  const chargesGst =
    !isExport &&
    (input.companyGstin === undefined || Boolean(input.companyGstin?.trim()))
  let taxableTotal = new Decimal(0)
  let gstTotal = new Decimal(0)
  let cogsTotal = new Decimal(0)

  const lines: Array<SalesInvoiceLineRecord> = input.lines.map((line) => {
    const discountPercent = money(line.discountPercent ?? '0')
    const gross = money(line.quantity).mul(money(line.rate))
    const discountAmount = gross.mul(discountPercent).div(100)
    const net = Decimal.max(gross.minus(discountAmount), new Decimal(0))
    const lineGstRate = chargesGst ? line.gstRate : '0.00'
    const gstRate = money(lineGstRate)

    const supply = {
      gstRate: lineGstRate,
      companyStateCode: input.companyStateCode,
      partyStateCode: input.customerStateCode,
    }
    // An inclusive price keeps taxable + GST equal to the price entered.
    const gst =
      taxMode === 'inclusive' && gstRate.gt(0)
        ? calculateInclusiveGst({
            inclusiveAmount: formatMoney(net),
            ...supply,
          })
        : calculateGst({ taxableAmount: formatMoney(net), ...supply })

    // A batch part carries its share of the original line's rounding, so an
    // unchanged one keeps its amounts and the total does not drift on edit.
    const unchanged = line.batchNo
      ? input.keptLines?.find(
          (kept) =>
            kept.itemId === line.itemId &&
            kept.batchNo === line.batchNo &&
            money(kept.quantity).eq(money(line.quantity)) &&
            money(kept.rate).eq(money(line.rate)) &&
            money(kept.gstRate).eq(money(lineGstRate)) &&
            money(kept.discountPercent).eq(discountPercent) &&
            (input.taxMode ?? 'exclusive') === input.keptTaxMode,
        )
      : undefined
    const amounts = {
      discountAmount: unchanged?.discountAmount ?? formatMoney(discountAmount),
      taxableAmount: unchanged?.taxableAmount ?? gst.taxableAmount,
      gstAmount: unchanged?.gstAmount ?? gst.totalGstAmount,
      lineTotal:
        unchanged?.lineTotal ??
        (taxMode === 'inclusive' ? formatMoney(net) : gst.totalAmount),
    }

    taxableTotal = taxableTotal.plus(money(amounts.taxableAmount))
    gstTotal = gstTotal.plus(money(amounts.gstAmount))

    return {
      ...line,
      ...billLineExtras(line),
      gstRate: lineGstRate,
      id: crypto.randomUUID(),
      discountPercent: formatMoney(discountPercent),
      ...amounts,
      godownName: line.godownName ?? input.godownName ?? null,
    }
  })

  const freight = money(input.freight ?? '0')
  const packing = money(input.packing ?? '0')
  const roundOff = money(input.roundOff ?? '0')
  const billDiscount = money(input.billDiscount ?? '0')
  const sundryNet = freight.plus(packing).plus(roundOff).minus(billDiscount)
  const billAmount = taxableTotal.plus(gstTotal).plus(sundryNet)
  const tcs = computeWithholding(billAmount, input.tcsRate)
  if (money(tcs.amount).gt(0) && !input.tcsAccountId) {
    throw new InvalidWithholdingError('The TCS Payable ledger is missing.')
  }
  const totalAmount = billAmount.plus(tcs.amount)
  const invoiceId = crypto.randomUUID()
  const settlement = input.payments
    ? resolveSalePayments(formatMoney(totalAmount), input.payments)
    : null
  const isCash = settlement
    ? isFullCashSale(settlement.due, settlement.applied, input.cashAccountId)
    : input.paymentMode === 'cash'
  const amountDue = isCash
    ? new Decimal(0)
    : money(settlement?.due ?? formatMoney(totalAmount))

  assertTaxInvoiceCompanyAddress({
    gstin: input.companyGstin ?? null,
    addressLine1: input.companyAddressLine1,
    addressLine2: input.companyAddressLine2,
    city: input.companyCity,
    pincode: input.companyPincode,
  })

  const customer = await deps.parties.findById(input.customerId)
  if (!customer) {
    throw new Error(`Customer not found: ${input.customerId}`)
  }

  if (
    isExport &&
    (!isExportSupply(customer.stateCode) || customer.gstin?.trim())
  ) {
    throw new ExportCustomerError()
  }

  const partySnapshot = buildInvoicePartySnapshot(customer, input)
  assertTaxInvoicePartyAddress({
    partyName: customer.name,
    partyGstin: customer.gstin,
    billingAddress: partySnapshot.partyBillingAddressSnapshot,
    invoiceTotal: formatMoney(billAmount),
  })

  if (customer.isWalkIn && amountDue.gt(0)) {
    throw new WalkInCreditError()
  }

  if (amountDue.gt(0)) {
    if (customer.creditLimit) {
      const limit = new Decimal(customer.creditLimit)
      if (limit.gt(0)) {
        const projected = await projectedCustomerOutstanding(
          deps.invoices,
          input.companyId,
          input.customerId,
          amountDue,
        )
        if (projected.gt(limit)) {
          throw new CreditLimitExceededError(
            customer.name,
            limit.toFixed(2),
            projected.toFixed(2),
          )
        }
      }
    }
  }

  const settlementAccountId = isCash
    ? input.cashAccountId
    : input.receivableAccountId

  const ledgerLines = [
    {
      ledgerAccountId: settlementAccountId,
      debit: formatMoney(totalAmount),
      credit: '0.00',
    },
    {
      ledgerAccountId: input.salesAccountId,
      debit: '0.00',
      credit: formatMoney(taxableTotal.plus(sundryNet)),
    },
  ]

  if (gstTotal.gt(0)) {
    ledgerLines.push({
      ledgerAccountId: input.outputGstAccountId,
      debit: '0.00',
      credit: formatMoney(gstTotal),
    })
  }

  if (money(tcs.amount).gt(0) && input.tcsAccountId) {
    ledgerLines.push({
      ledgerAccountId: input.tcsAccountId,
      debit: '0.00',
      credit: tcs.amount,
    })
  }

  // Each item is read once per invoice; on Neon every read is a round trip.
  const itemLookups = new Map<string, ReturnType<ItemRepository['findById']>>()
  const findItem = (itemId: string) => {
    const lookup = itemLookups.get(itemId) ?? deps.items.findById(itemId)
    itemLookups.set(itemId, lookup)
    return lookup
  }

  const allowsShortage =
    (await deps.settings?.find(input.companyId))?.blockNegativeStock === false
  const stockLines: Array<RecordStockMovementInput> = []
  const batchItemIds: Array<string> = []
  for (const line of lines) {
    if ((await findItem(line.itemId))?.tracksBatch) {
      batchItemIds.push(line.itemId)
    }
  }
  const batches = await batchStock(deps.stock, input.companyId, batchItemIds)
  // A backdated bill must not sell stock that has expired since. A batch the
  // invoice being edited already had stays on its own date.
  const today = indiaDate()
  const heldOf = (
    held: Array<{
      itemId: string
      batchNo?: string
      quantity: string
      freeQuantity?: string
      unitFactor?: string
    }>,
    line: { itemId: string; batchNo?: string },
  ) =>
    held
      .filter(
        (entry) =>
          entry.itemId === line.itemId && entry.batchNo === line.batchNo,
      )
      .reduce((sum, entry) => sum.plus(baseQuantity(entry)), new Decimal(0))
  const onDate = (line: { itemId: string; batchNo?: string }) => {
    const kept = heldOf(input.keptLines ?? [], line)
    return input.invoiceDate > today ||
      (kept.gt(0) && heldOf(lines, line).lte(kept))
      ? input.invoiceDate
      : today
  }
  // Lines naming a batch take theirs first, so a line left on automatic does
  // not use it up.
  for (const line of lines) {
    const item = await findItem(line.itemId)
    line.unitFactor = unitFactorFor(item, line.unit, line.unitFactor)
    if (!item?.tracksBatch || !line.batchNo) continue
    Object.assign(
      line,
      takeFromBatch(batches, {
        itemId: line.itemId,
        itemName: item.name,
        quantity: baseQuantity(line),
        batchNo: line.batchNo,
        onDate: onDate(line),
      }),
    )
  }
  // A line with no batch chosen becomes one line for each batch it draws on.
  for (let index = lines.length - 1; index >= 0; index -= 1) {
    const line = lines[index]
    const item = await findItem(line.itemId)
    if (!item?.tracksBatch || line.batchNo) continue
    const parts = allocateBatches(batches, {
      itemId: line.itemId,
      itemName: item.name,
      quantity: suppliedQuantity(line),
      unitFactor: line.unitFactor,
      onDate: onDate(line),
    })
    lines.splice(index, 1, ...splitBatchLine(line, parts))
  }
  for (const line of lines) {
    const item = await findItem(line.itemId)
    line.unitFactor = unitFactorFor(item, line.unit, line.unitFactor)
    if (item) {
      const sold = await sellHandsets(deps.units, item, {
        quantity: suppliedQuantity(line),
        unit: line.unit,
        imeis: line.imeis ?? undefined,
        godownName: line.godownName,
        salesInvoiceId: invoiceId,
      })
      line.imeis = sold.length > 0 ? sold : null
    }
    if (item && !item.tracksInventory) {
      continue
    }

    const batch = item?.tracksBatch
      ? { batchNo: line.batchNo ?? '', expiryDate: line.expiryDate ?? '' }
      : { batchNo: '', expiryDate: '' }
    Object.assign(line, batch)
    stockLines.push({
      ...batch,
      companyId: input.companyId,
      itemId: line.itemId,
      itemName: item?.name ?? line.description,
      movementType: 'sale_out',
      quantity: baseQuantity(line),
      unit: stockUnit(item, line),
      referenceType: 'sales_invoice',
      referenceId: invoiceId,
      occurredOn: input.invoiceDate,
      godownName: line.godownName,
      shortageRate: allowsShortage ? (item?.purchaseRate ?? '0') : undefined,
    })
  }
  for (const movement of await recordStockMovements(
    deps.stock,
    deps.stock,
    stockLines,
  )) {
    cogsTotal = cogsTotal.plus(money(movement.value))
  }

  if (input.cogsAccountId && input.stockAccountId && cogsTotal.gt(0)) {
    ledgerLines.push(
      {
        ledgerAccountId: input.cogsAccountId,
        debit: formatMoney(cogsTotal),
        credit: '0.00',
      },
      {
        ledgerAccountId: input.stockAccountId,
        debit: '0.00',
        credit: formatMoney(cogsTotal),
      },
    )
  }

  const ledgerEntry = await postLedgerEntry(deps.posting, {
    companyId: input.companyId,
    entryDate: input.invoiceDate,
    narration:
      input.narration?.trim() || `Sales invoice ${input.invoiceNumber}`,
    voucherType: 'sales',
    lines: ledgerLines,
  })

  const invoice: SalesInvoiceRecord = {
    id: invoiceId,
    companyId: input.companyId,
    customerId: input.customerId,
    invoiceNumber: input.invoiceNumber,
    invoiceDate: input.invoiceDate,
    placeOfSupply: input.placeOfSupply ?? input.customerStateCode,
    reverseCharge: input.reverseCharge ?? false,
    paymentMode: isCash ? 'cash' : 'credit',
    paymentStatus: isCash ? 'Paid' : 'Pending',
    taxMode,
    narration: input.narration?.trim() || '',
    freight: formatMoney(freight),
    packing: formatMoney(packing),
    roundOff: formatMoney(roundOff),
    billDiscount: formatMoney(billDiscount),
    godownName: input.godownName ?? null,
    dueDate: input.dueDate?.trim() || input.invoiceDate,
    poReference: input.poReference?.trim() || '',
    transportMode: input.transportMode?.trim() || '',
    vehicleNo: input.vehicleNo?.trim() || '',
    lrNumber: input.lrNumber?.trim() || '',
    challanRef: input.challanRef?.trim() || '',
    terms: input.terms?.trim() || '',
    salesperson: cleanSalesperson(input.salesperson),
    tcsRate: tcs.rate,
    tcsAmount: tcs.amount,
    status: 'posted',
    ...partySnapshot,
    taxableAmount: formatMoney(taxableTotal),
    totalGstAmount: formatMoney(gstTotal),
    totalAmount: formatMoney(totalAmount),
    outstandingAmount: isCash ? '0.00' : formatMoney(totalAmount),
    ledgerEntryId: ledgerEntry.id,
    lines,
    createdAt: new Date(),
  }

  return deps.invoices.create(invoice)
}

export class InvoiceNotFoundError extends DomainError {
  constructor(invoiceId: string) {
    super(`Sales invoice not found: ${invoiceId}`)
    this.name = 'InvoiceNotFoundError'
  }
}

export class InvoiceCompanyMismatchError extends DomainError {
  constructor(invoiceId: string, companyId: string) {
    super(`Sales invoice ${invoiceId} does not belong to company ${companyId}`)
    this.name = 'InvoiceCompanyMismatchError'
  }
}

export class InvoiceAlreadyCancelledError extends DomainError {
  constructor(invoiceNumber: string) {
    super(`Sales invoice ${invoiceNumber} is already cancelled`)
    this.name = 'InvoiceAlreadyCancelledError'
  }
}

export class ExportCustomerError extends DomainError {
  constructor() {
    super(
      'Only a customer outside India, without a GSTIN, can be billed as an export.',
    )
    this.name = 'ExportCustomerError'
  }
}

export class InvoiceNotEditableError extends DomainError {
  constructor(
    message = 'This invoice has a payment or return against it, so it cannot be edited.',
  ) {
    super(message)
    this.name = 'InvoiceNotEditableError'
  }
}

export class InvoiceNotCancellableError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'InvoiceNotCancellableError'
  }
}

/**
 * Money received and goods returned against an invoice. A cash sale is paid as
 * it is billed, and cancelling it reverses that too.
 */
async function recordedAgainst(
  creditDebitNotes: Pick<CreditDebitNoteRepository, 'listByReference'>,
  invoice: SalesInvoiceRecord,
) {
  const notes = await creditDebitNotes.listByReference(
    invoice.companyId,
    invoice.id,
  )
  // Money taken with the bill is cancelled along with it.
  return { notes, paid: hasLaterSettlement(invoice) }
}

/**
 * Editing cancels the invoice and posts a new one. Money or goods already
 * recorded against it would be left pointing at a cancelled document. A
 * cancelled or foreign invoice is refused by the cancellation itself.
 */
export async function assertInvoiceEditable(
  deps: {
    invoices: SalesInvoiceRepository
    creditDebitNotes: Pick<CreditDebitNoteRepository, 'listByReference'>
    eWayBills?: Pick<EWayBillRepository, 'findBySource'>
  },
  input: CancelSalesInvoiceInput,
) {
  const invoice = deps.invoices.lockById
    ? await deps.invoices.lockById(input.invoiceId)
    : await deps.invoices.findById(input.invoiceId)
  if (!invoice || invoice.companyId !== input.companyId) return

  const { notes, paid } = await recordedAgainst(deps.creditDebitNotes, invoice)
  if (paid || notes.length > 0) throw new InvoiceNotEditableError()

  // The portal's bill cites the old invoice number.
  const eWayBill = await deps.eWayBills?.findBySource(input.companyId, {
    kind: 'invoice',
    id: input.invoiceId,
  })
  if (eWayBill) {
    throw new InvoiceNotEditableError(
      'Remove the e-way bill recorded against this invoice before editing it.',
    )
  }
}

export async function cancelSalesInvoice(
  deps: CancelSalesInvoiceDependencies,
  input: CancelSalesInvoiceInput,
): Promise<SalesInvoiceRecord> {
  const invoice = deps.invoices.lockById
    ? await deps.invoices.lockById(input.invoiceId)
    : await deps.invoices.findById(input.invoiceId)

  if (!invoice) {
    throw new InvoiceNotFoundError(input.invoiceId)
  }

  if (invoice.companyId !== input.companyId) {
    throw new InvoiceCompanyMismatchError(input.invoiceId, input.companyId)
  }

  if (invoice.status === 'cancelled') {
    throw new InvoiceAlreadyCancelledError(invoice.invoiceNumber)
  }

  // A return has already reversed part of the sale, so reversing all of it
  // would count that part twice. A receipt would stay adjusted against a
  // cancelled invoice instead of returning to the customer as an advance.
  const { notes, paid } = await recordedAgainst(deps.creditDebitNotes, invoice)
  if (notes.length > 0) {
    throw new InvoiceNotCancellableError(
      `This invoice has a return (credit note ${notes[0].noteNumber}) against it, so it cannot be cancelled.`,
    )
  }
  if (paid) {
    throw new InvoiceNotCancellableError(
      'This invoice has a payment against it. Cancel the receipt first, then cancel the invoice.',
    )
  }

  const cancelledInvoice = await cancelSaleReceipts(deps, invoice)

  const originalEntry = deps.posting.findById
    ? await deps.posting.findById(invoice.ledgerEntryId)
    : (await deps.posting.listByCompanyId(invoice.companyId)).find(
        (entry) => entry.id === invoice.ledgerEntryId,
      )

  if (!originalEntry) {
    throw new Error(
      `Ledger entry not found for sales invoice ${invoice.invoiceNumber}`,
    )
  }

  await postLedgerEntry(deps.posting, {
    companyId: invoice.companyId,
    entryDate: invoice.invoiceDate,
    narration: `Cancellation of sales invoice ${invoice.invoiceNumber}`,
    voucherType: 'sales',
    lines: originalEntry.lines.map((line) => ({
      ledgerAccountId: line.ledgerAccountId,
      debit: line.credit,
      credit: line.debit,
    })),
  })

  // The reversal above restores COGS at the cost the sale removed, so stock
  // must come back at that same cost, not at today's average. A sale with no
  // recorded cost (before values were tracked) comes back at the average.
  const saleMovements = await deps.stock.listByReference(
    invoice.companyId,
    'sales_invoice',
    invoice.id,
  )

  const returnLines: Array<RecordStockMovementInput> = []
  for (const line of invoice.lines) {
    const item = await deps.items.findById(line.itemId)
    if (item && !item.tracksInventory) {
      continue
    }

    const saleIndex = saleMovements.findIndex(
      (movement) =>
        movement.itemId === line.itemId &&
        (movement.batchNo ?? '') === (line.batchNo ?? ''),
    )
    const saleMovement =
      saleIndex === -1 ? null : saleMovements.splice(saleIndex, 1)[0]

    returnLines.push({
      batchNo: line.batchNo,
      expiryDate: line.expiryDate,
      companyId: invoice.companyId,
      itemId: line.itemId,
      movementType: 'sales_return_in',
      quantity: baseQuantity(line),
      unit: stockUnit(item, line),
      referenceType: 'sales_invoice_cancel',
      referenceId: invoice.id,
      occurredOn: invoice.invoiceDate,
      godownName: line.godownName,
      value:
        saleMovement && money(saleMovement.value).gt(0)
          ? saleMovement.value
          : undefined,
    })
  }
  await recordStockMovements(deps.stock, deps.stock, returnLines)
  await releaseSoldHandsets(deps.units, invoice.companyId, invoice.id)

  if (deps.dashboard) {
    const stockOutQuantity = invoice.lines
      .reduce((sum, line) => sum + Number(baseQuantity(line)), 0)
      .toFixed(0)

    await reverseSalesSummary(deps.dashboard, {
      companyId: invoice.companyId,
      summaryDate: invoice.invoiceDate,
      salesAmount: saleValue(invoice),
      // What the sale itself added: a receipt cancelled later did not touch it.
      receivableAmount:
        invoice.paymentMode === 'cash'
          ? invoice.outstandingAmount
          : formatMoney(
              money(invoice.totalAmount).minus(
                sumSalePayments(invoice.payments ?? []),
              ),
            ),
      stockOutQuantity,
    })
  }

  return deps.invoices.save({ ...cancelledInvoice, status: 'cancelled' })
}

/** Cancels the receipts taken with the bill and returns the invoice after it. */
async function cancelSaleReceipts(
  deps: CancelSalesInvoiceDependencies,
  invoice: SalesInvoiceRecord,
): Promise<SalesInvoiceRecord> {
  const payments = activeSalePayments(invoice.payments)
  if (payments.length === 0) return invoice
  const { bills, paymentVouchers } = deps
  if (!bills || !paymentVouchers) {
    throw new Error('Receipts are needed to cancel a paid sales invoice')
  }
  for (const payment of payments) {
    await cancelPaymentVoucher(
      { ...deps, bills, paymentVouchers },
      { companyId: invoice.companyId, voucherId: payment.voucherId },
    )
  }
  return (await deps.invoices.findById(invoice.id)) ?? invoice
}
