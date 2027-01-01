import {
  BatchStockError,
  assertBatchesReceived,
  settleBatchExpiry,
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
import { registerHandsets } from '#/features/inventory/item-unit-service.ts'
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

import { spreadBillDiscount } from '#/features/accounting/voucher-math.ts'
import type { TaxMode } from '#/features/accounting/voucher-math.ts'
import type { InvoicePartySnapshot } from '#/features/gst/tax-invoice-compliance.ts'
import type { LedgerPostingRepository } from '#/features/accounting/posting-engine.ts'
import type {
  StockBalanceRepository,
  StockMovementRepository,
} from '#/features/inventory/stock-movement-service.ts'
import type { ItemRepository } from '#/features/inventory/item-service.ts'
import type { PartyRepository } from '#/features/parties/party-service.ts'
import type {
  VoucherListSummary,
  VoucherSummaryOptions,
} from '#/features/documents/voucher-list-summary.ts'
import type { ListQueryOptions } from '#/lib/list-query.ts'

export type PurchaseBillLineInput = BillLineExtras & {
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
  /** One entry per handset, for an IMEI-tracked item. */
  imeis?: Array<ImeiPair> | null
}

export type PostPurchaseBillInput = {
  companyId: string
  companyStateCode: string
  companyGstin?: string | null
  companyAddressLine1?: string
  companyAddressLine2?: string
  companyCity?: string
  companyPincode?: string
  financialYearStart: string
  supplierId: string
  supplierStateCode?: string
  supplierBillNumber: string
  billDate: string
  /** The bill date when missing or blank. */
  dueDate?: string
  placeOfSupply?: string
  /**
   * The recipient pays the GST (RCM): the supplier is owed the value only,
   * and the GST is booked as our liability with matching input credit.
   */
  reverseCharge?: boolean
  /** "GST Payable (Reverse Charge)" ledger; required with `reverseCharge`. */
  reverseChargeAccountId?: string
  taxMode?: TaxMode
  narration?: string
  freight?: string
  packing?: string
  roundOff?: string
  billDiscount?: string
  /**
   * Takes the bill discount off the lines' taxable value, so it lowers the
   * GST. Otherwise it comes off the total, after GST.
   */
  billDiscountBeforeGst?: boolean
  /** TDS percent typed by the user, held back on the value before GST. */
  /** The bill this one takes the place of, when it is an edit. */
  replacesBillId?: string
  tdsRate?: string
  /** "TDS Payable" ledger; required with a rate. */
  tdsAccountId?: string
  godownName?: string | null
  poReference?: string
  transportMode?: string
  vehicleNo?: string
  lrNumber?: string
  challanRef?: string
  purchaseAccountId: string
  inputGstAccountId: string
  payableAccountId: string
  stockAccountId: string
  skipStockMovement?: boolean
  lines: Array<PurchaseBillLineInput>
}

export type PurchaseBillLineRecord = PurchaseBillLineInput & {
  id: string
  discountPercent: string
  discountAmount: string
  taxableAmount: string
  gstAmount: string
  lineTotal: string
  godownName: string | null
}

export type PurchaseBillRecord = {
  id: string
  companyId: string
  financialYearStart: string
  supplierId: string
  supplierBillNumber: string
  billDate: string
  dueDate: string
  placeOfSupply: string
  reverseCharge: boolean
  status: 'posted' | 'cancelled'
  paymentStatus: 'Paid' | 'Part paid' | 'Pending'
  taxMode: TaxMode
  narration: string
  freight: string
  packing: string
  roundOff: string
  billDiscount: string
  godownName: string | null
  poReference: string
  transportMode: string
  vehicleNo: string
  lrNumber: string
  challanRef: string
  taxableAmount: string
  totalGstAmount: string
  /** What the supplier is owed: the bill less TDS. */
  totalAmount: string
  tdsRate?: string
  tdsAmount?: string
  outstandingAmount: string
  ledgerEntryId: string
  lines: Array<PurchaseBillLineRecord>
  createdAt: Date
} & InvoicePartySnapshot

export interface PurchaseBillRepository {
  /** The live bill with this number; a cancelled one frees its number. */
  findBySupplierBillNumber: (input: {
    companyId: string
    supplierId: string
    supplierBillNumber: string
    financialYearStart: string
  }) => Promise<PurchaseBillRecord | null>
  create: (bill: PurchaseBillRecord) => Promise<PurchaseBillRecord>
  findById: (id: string) => Promise<PurchaseBillRecord | null>
  /** Row-locking read for read-modify-write inside a transaction. */
  lockById?: (id: string) => Promise<PurchaseBillRecord | null>
  save: (bill: PurchaseBillRecord) => Promise<PurchaseBillRecord>
  /** Rewrites the IMEI numbers kept on one line. */
  saveLineImeis?: (
    billId: string,
    lineId: string,
    imeis: Array<{ imei1: string; imei2?: string }>,
  ) => Promise<void>
  /** Leaves cancelled bills out unless `includeCancelled` asks for them. */
  listByCompanyId: (
    companyId: string,
    options?: ListQueryOptions,
  ) => Promise<Array<PurchaseBillRecord>>
  /** Totals of all live documents a list filter matches, paging aside. */
  summarizeByCompanyId?: (
    companyId: string,
    options: VoucherSummaryOptions,
  ) => Promise<VoucherListSummary>
  /** The newest prices of one item, cancelled documents left out. */
  listItemPrices?: (
    companyId: string,
    query: ItemPriceQuery,
  ) => Promise<Array<ItemPriceRecord>>
}

export type PurchaseBillDependencies = {
  bills: PurchaseBillRepository
  posting: LedgerPostingRepository
  stock: StockMovementRepository & StockBalanceRepository
  items?: ItemRepository
  parties?: PartyRepository
  units?: ItemUnitRepository
}

export class InvalidReverseChargeBillError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidReverseChargeBillError'
  }
}

export class InvalidBillDiscountError extends DomainError {
  constructor() {
    super('Bill discount is more than the value of the bill.')
    this.name = 'InvalidBillDiscountError'
  }
}

export class DuplicateSupplierBillError extends DomainError {
  constructor(supplierBillNumber: string) {
    super(
      `Supplier bill number already exists for this financial year: ${supplierBillNumber}`,
    )
    this.name = 'DuplicateSupplierBillError'
  }
}

/** What was bought: the amount owed plus the TDS held back from it. */
export function purchaseValue(bill: {
  totalAmount: string
  tdsAmount?: string
}) {
  return new Decimal(bill.totalAmount).plus(bill.tdsAmount || 0).toFixed(2)
}

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

function money(value: string) {
  return new Decimal(value || '0')
}

function formatMoney(value: Decimal) {
  return value.toFixed(2)
}

/**
 * Landed cost per line: its taxable value plus a taxable-weighted share of
 * freight, packing, round-off and bill discount. The last line takes the
 * rounding remainder so the costs add up to the bill exactly.
 */
function allocateLineCosts(
  lines: Array<PurchaseBillLineRecord>,
  taxableTotal: Decimal,
  sundryNet: Decimal,
): Array<Decimal> {
  let allocated = new Decimal(0)

  return lines.map((line, index) => {
    const taxable = money(line.taxableAmount)
    const share =
      index === lines.length - 1
        ? sundryNet.minus(allocated)
        : taxableTotal.isZero()
          ? new Decimal(0)
          : sundryNet.mul(taxable).div(taxableTotal).toDecimalPlaces(2)
    allocated = allocated.plus(share)
    return taxable.plus(share)
  })
}

export async function postPurchaseBill(
  deps: PurchaseBillDependencies,
  input: PostPurchaseBillInput,
): Promise<PurchaseBillRecord> {
  const duplicate = await deps.bills.findBySupplierBillNumber({
    companyId: input.companyId,
    supplierId: input.supplierId,
    supplierBillNumber: input.supplierBillNumber,
    financialYearStart: input.financialYearStart,
  })

  if (duplicate) {
    throw new DuplicateSupplierBillError(input.supplierBillNumber)
  }

  if (!deps.parties) {
    throw new Error('Party repository is required to post purchase bills')
  }

  const supplier = await deps.parties.findById(input.supplierId)
  if (!supplier) {
    throw new Error(`Supplier not found: ${input.supplierId}`)
  }

  const taxMode = input.taxMode ?? 'exclusive'
  const reverseCharge = input.reverseCharge ?? false
  if (reverseCharge && taxMode === 'inclusive') {
    throw new InvalidReverseChargeBillError(
      'Enter reverse charge bills with prices before GST; the supplier does not charge GST on them.',
    )
  }
  if (reverseCharge && !input.reverseChargeAccountId) {
    throw new InvalidReverseChargeBillError(
      'The GST Payable (Reverse Charge) ledger is missing.',
    )
  }
  const partyStateCode = input.supplierStateCode ?? supplier.stateCode
  let taxableTotal = new Decimal(0)
  let gstTotal = new Decimal(0)

  const priced = input.lines.map((line) => {
    const gross = money(line.quantity).mul(money(line.rate))
    const discountPercent = money(line.discountPercent ?? '0')
    const net = Decimal.max(
      gross.minus(gross.mul(discountPercent).div(100)),
      new Decimal(0),
    )
    const supply = {
      gstRate: line.gstRate,
      companyStateCode: input.companyStateCode,
      partyStateCode,
    }
    // An inclusive price keeps taxable + GST equal to the price entered.
    const gst =
      taxMode === 'inclusive' && money(line.gstRate).gt(0)
        ? calculateInclusiveGst({
            inclusiveAmount: formatMoney(net),
            ...supply,
          })
        : calculateGst({ taxableAmount: formatMoney(net), ...supply })
    return { line, gross, discountPercent, net, supply, gst }
  })

  // A discount before GST becomes part of each line's own discount.
  const beforeGst = input.billDiscountBeforeGst ?? false
  const pricedAmounts = priced.map(({ gst }) => gst.taxableAmount)
  if (
    beforeGst &&
    money(input.billDiscount ?? '0').gt(
      pricedAmounts.reduce((sum, value) => sum.plus(value), new Decimal(0)),
    )
  ) {
    throw new InvalidBillDiscountError()
  }
  const shares = spreadBillDiscount(
    pricedAmounts,
    beforeGst ? (input.billDiscount ?? '0') : '0',
  )

  const lines: Array<PurchaseBillLineRecord> = priced.map((entry, index) => {
    const { line, gross, supply } = entry
    let { gst, net, discountPercent } = entry
    const share = money(shares[index])
    if (share.gt(0)) {
      gst = calculateGst({
        taxableAmount: formatMoney(money(gst.taxableAmount).minus(share)),
        ...supply,
      })
      net = money(taxMode === 'inclusive' ? gst.totalAmount : gst.taxableAmount)
      discountPercent = gross.minus(net).div(gross).mul(100)
    }

    taxableTotal = taxableTotal.plus(money(gst.taxableAmount))
    gstTotal = gstTotal.plus(money(gst.totalGstAmount))

    return {
      ...line,
      ...billLineExtras(line),
      id: crypto.randomUUID(),
      discountPercent: formatMoney(discountPercent),
      discountAmount: formatMoney(
        share.gt(0) ? gross.minus(net) : gross.mul(discountPercent).div(100),
      ),
      taxableAmount: gst.taxableAmount,
      gstAmount: gst.totalGstAmount,
      lineTotal: reverseCharge
        ? gst.taxableAmount
        : taxMode === 'inclusive'
          ? formatMoney(net)
          : gst.totalAmount,
      godownName: line.godownName ?? input.godownName ?? null,
    }
  })

  const freight = money(input.freight ?? '0')
  const packing = money(input.packing ?? '0')
  const roundOff = money(input.roundOff ?? '0')
  const billDiscount = money(beforeGst ? '0' : (input.billDiscount ?? '0'))
  const sundryNet = freight.plus(packing).plus(roundOff).minus(billDiscount)
  // Under reverse charge the supplier's bill carries no GST.
  const billAmount = taxableTotal
    .plus(reverseCharge ? 0 : gstTotal)
    .plus(sundryNet)
  const tds = computeWithholding(taxableTotal.plus(sundryNet), input.tdsRate)
  if (money(tds.amount).gt(0) && !input.tdsAccountId) {
    throw new InvalidWithholdingError('The TDS Payable ledger is missing.')
  }
  if (money(tds.amount).gt(billAmount)) {
    throw new InvalidWithholdingError('TDS is more than the bill.')
  }
  const totalAmount = billAmount.minus(tds.amount)
  const billId = crypto.randomUUID()

  assertTaxInvoiceCompanyAddress({
    gstin: input.companyGstin ?? null,
    addressLine1: input.companyAddressLine1,
    addressLine2: input.companyAddressLine2,
    city: input.companyCity,
    pincode: input.companyPincode,
  })

  const partySnapshot = buildInvoicePartySnapshot(supplier)
  assertTaxInvoicePartyAddress({
    partyName: supplier.name,
    partyGstin: supplier.gstin,
    billingAddress: partySnapshot.partyBillingAddressSnapshot,
    invoiceTotal: formatMoney(billAmount),
  })

  const inventoryDebit = taxableTotal.plus(sundryNet)
  const lineCosts = allocateLineCosts(lines, taxableTotal, sundryNet)
  const stockedLines: Array<{
    line: PurchaseBillLineRecord
    itemName: string
    baseUnit: string | undefined
    value: Decimal
  }> = []
  if (!input.skipStockMovement) {
    for (const [index, line] of lines.entries()) {
      const item = deps.items ? await deps.items.findById(line.itemId) : null
      if (item && !item.tracksInventory) {
        continue
      }
      stockedLines.push({
        line,
        itemName: item?.name ?? line.description,
        baseUnit: item?.baseUnit,
        value: lineCosts[index],
      })
    }
  }
  const stockDebit = stockedLines.reduce(
    (sum, entry) => sum.plus(entry.value),
    new Decimal(0),
  )

  const ledgerLines = [
    {
      ledgerAccountId: input.stockAccountId,
      debit: formatMoney(stockDebit),
      credit: '0.00',
    },
    {
      ledgerAccountId: input.purchaseAccountId,
      debit: formatMoney(inventoryDebit.minus(stockDebit)),
      credit: '0.00',
    },
    {
      ledgerAccountId: input.inputGstAccountId,
      debit: formatMoney(gstTotal),
      credit: '0.00',
    },
    {
      ledgerAccountId: input.payableAccountId,
      debit: '0.00',
      credit: formatMoney(totalAmount),
    },
    ...(money(tds.amount).gt(0) && input.tdsAccountId
      ? [
          {
            ledgerAccountId: input.tdsAccountId,
            debit: '0.00',
            credit: tds.amount,
          },
        ]
      : []),
    ...(reverseCharge && input.reverseChargeAccountId
      ? [
          {
            ledgerAccountId: input.reverseChargeAccountId,
            debit: '0.00',
            credit: formatMoney(gstTotal),
          },
        ]
      : []),
  ]

  for (const line of lines) {
    const item = deps.items ? await deps.items.findById(line.itemId) : null
    line.unitFactor = unitFactorFor(item, line.unit, line.unitFactor)
    if (!item) continue
    if (item.tracksBatch) {
      line.batchNo = line.batchNo?.trim() ?? ''
      line.expiryDate ??= ''
      if (!line.batchNo) {
        throw new BatchStockError(`${item.name}: enter the batch number.`)
      }
    } else {
      line.batchNo = ''
      line.expiryDate = ''
    }
    const imeis = await registerHandsets(deps.units, item, {
      quantity: suppliedQuantity(line),
      unit: line.unit,
      imeis: line.imeis ?? undefined,
      godownName: line.godownName,
      purchaseBillId: billId,
    })
    line.imeis = imeis.length > 0 ? imeis : null
  }

  if (input.skipStockMovement) {
    await assertBatchesReceived(deps.stock, input.companyId, lines)
  }
  await settleBatchExpiry(
    deps.stock,
    input.companyId,
    lines,
    input.replacesBillId,
  )

  const ledgerEntry = await postLedgerEntry(deps.posting, {
    companyId: input.companyId,
    entryDate: input.billDate,
    narration:
      input.narration?.trim() || `Purchase bill ${input.supplierBillNumber}`,
    voucherType: 'purchase',
    lines: ledgerLines.filter(
      (line) => !money(line.debit).isZero() || !money(line.credit).isZero(),
    ),
  })

  await recordStockMovements(
    deps.stock,
    deps.stock,
    stockedLines.map(({ line, itemName, baseUnit, value }) => ({
      companyId: input.companyId,
      itemId: line.itemId,
      itemName,
      value: formatMoney(value),
      movementType: 'purchase_in',
      quantity: baseQuantity(line),
      unit: stockUnit(baseUnit ? { baseUnit } : null, line),
      referenceType: 'purchase_bill',
      referenceId: billId,
      occurredOn: input.billDate,
      godownName: line.godownName,
      batchNo: line.batchNo,
      expiryDate: line.expiryDate,
    })),
  )

  const bill: PurchaseBillRecord = {
    id: billId,
    companyId: input.companyId,
    financialYearStart: input.financialYearStart,
    supplierId: input.supplierId,
    supplierBillNumber: input.supplierBillNumber,
    billDate: input.billDate,
    dueDate: input.dueDate?.trim() || input.billDate,
    placeOfSupply: input.placeOfSupply ?? input.companyStateCode,
    reverseCharge,
    status: 'posted',
    paymentStatus: 'Pending',
    taxMode,
    narration: input.narration?.trim() || '',
    freight: formatMoney(freight),
    packing: formatMoney(packing),
    roundOff: formatMoney(roundOff),
    billDiscount: formatMoney(billDiscount),
    godownName: input.godownName ?? null,
    poReference: input.poReference?.trim() || '',
    transportMode: input.transportMode?.trim() || '',
    vehicleNo: input.vehicleNo?.trim() || '',
    lrNumber: input.lrNumber?.trim() || '',
    challanRef: input.challanRef?.trim() || '',
    ...partySnapshot,
    taxableAmount: formatMoney(taxableTotal),
    totalGstAmount: formatMoney(gstTotal),
    totalAmount: formatMoney(totalAmount),
    tdsRate: tds.rate,
    tdsAmount: tds.amount,
    outstandingAmount: formatMoney(totalAmount),
    ledgerEntryId: ledgerEntry.id,
    lines,
    createdAt: new Date(),
  }

  return deps.bills.create(bill)
}
