import { DomainError } from '#/lib/domain-error.ts'
import Decimal from 'decimal.js'

import { orderAmounts } from '#/features/documents/order-amounts.ts'
import { nextDocumentNumber } from '#/features/documents/document-sequence-service.ts'

import type { DocumentSequenceRepository } from '#/features/documents/document-sequence-service.ts'

export type PurchaseOrderStatus = 'open' | 'closed' | 'cancelled'

export type PurchaseOrderLineInput = {
  itemId: string
  description: string
  quantity: string
  unit: string
  rate: string
  gstRate: string
  note?: string
}

export type CreatePurchaseOrderInput = {
  companyId: string
  supplierId: string
  orderNumber: string
  orderDate: string
  /** When the goods are expected. */
  dueDate?: string
  narration?: string
  lines: Array<PurchaseOrderLineInput>
}

export type PurchaseOrderLineRecord = PurchaseOrderLineInput & {
  id: string
  lineTotal: string
}

export type PurchaseOrderRecord = {
  id: string
  companyId: string
  supplierId: string
  orderNumber: string
  orderDate: string
  dueDate?: string
  status: PurchaseOrderStatus
  narration: string
  totalAmount: string
  lines: Array<PurchaseOrderLineRecord>
  createdAt: Date
}

export interface PurchaseOrderRepository {
  create: (order: PurchaseOrderRecord) => Promise<PurchaseOrderRecord>
  listByCompanyId: (companyId: string) => Promise<Array<PurchaseOrderRecord>>
  findById: (
    companyId: string,
    orderId: string,
  ) => Promise<PurchaseOrderRecord | null>
  updateStatus: (
    companyId: string,
    orderId: string,
    status: PurchaseOrderStatus,
  ) => Promise<PurchaseOrderRecord>
}

export class InvalidPurchaseOrderError extends DomainError {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidPurchaseOrderError'
  }
}

Decimal.set({ precision: 20, rounding: Decimal.ROUND_HALF_UP })

export async function createPurchaseOrder(
  repository: PurchaseOrderRepository,
  input: CreatePurchaseOrderInput,
): Promise<PurchaseOrderRecord> {
  if (input.lines.length === 0) {
    throw new InvalidPurchaseOrderError(
      'Purchase order requires at least one line',
    )
  }

  const lines: Array<PurchaseOrderLineRecord> = input.lines.map((line) => {
    const lineTotal = new Decimal(line.quantity).mul(line.rate).toFixed(2)
    return {
      ...line,
      id: crypto.randomUUID(),
      lineTotal,
    }
  })

  const { totalAmount } = orderAmounts(lines)

  return repository.create({
    id: crypto.randomUUID(),
    companyId: input.companyId,
    supplierId: input.supplierId,
    orderNumber: input.orderNumber.trim(),
    orderDate: input.orderDate,
    dueDate: input.dueDate ?? '',
    status: 'open',
    narration: input.narration?.trim() ?? '',
    totalAmount,
    lines,
    createdAt: new Date(),
  })
}

export async function listPurchaseOrdersByCompany(
  repository: PurchaseOrderRepository,
  companyId: string,
) {
  return repository.listByCompanyId(companyId)
}

export async function getPurchaseOrderById(
  repository: PurchaseOrderRepository,
  companyId: string,
  orderId: string,
) {
  const order = await repository.findById(companyId, orderId)

  if (!order) {
    throw new InvalidPurchaseOrderError(`Purchase order not found: ${orderId}`)
  }

  return order
}

/** The number typed for an order or goods receipt, or the next in its series. */
export async function resolvePurchaseDocumentNumber(
  sequences: DocumentSequenceRepository,
  input: {
    companyId: string
    financialYearId: string | undefined
    series: 'PO' | 'GRN'
    typed: string | undefined
    used: Array<string>
  },
): Promise<string> {
  const used = new Set(input.used)
  const typed = input.typed?.trim()
  if (typed) {
    if (used.has(typed)) {
      throw new InvalidPurchaseOrderError(
        `${typed} is already used. Enter another number or leave it blank.`,
      )
    }
    return typed
  }
  if (!input.financialYearId) {
    throw new InvalidPurchaseOrderError(
      'Set up a financial year before creating purchase documents.',
    )
  }
  let number: string
  do {
    number = await nextDocumentNumber(sequences, {
      companyId: input.companyId,
      financialYearId: input.financialYearId,
      voucherType: 'purchase',
      series: input.series,
      padLength: 4,
    })
  } while (used.has(number))
  return number
}

export async function cancelPurchaseOrder(
  repository: PurchaseOrderRepository,
  companyId: string,
  orderId: string,
) {
  const order = await getPurchaseOrderById(repository, companyId, orderId)
  if (order.status !== 'open') {
    throw new InvalidPurchaseOrderError('Only an open order can be cancelled.')
  }
  return repository.updateStatus(companyId, orderId, 'cancelled')
}
