import { describe, expect, test } from 'vitest'

import { InMemoryDocumentSequenceRepository } from '#/features/documents/document-sequence-store.ts'
import {
  cancelPurchaseOrder,
  createPurchaseOrder,
  resolvePurchaseDocumentNumber,
} from '#/features/purchases/purchase-order-service.ts'
import { InMemoryPurchaseOrderRepository } from '#/features/purchases/purchase-order-store.ts'

const companyId = 'company-1'

describe('purchase order numbers', () => {
  const numberFor = (
    sequences: InMemoryDocumentSequenceRepository,
    typed: string,
    used: Array<string> = [],
  ) =>
    resolvePurchaseDocumentNumber(sequences, {
      companyId,
      financialYearId: 'fy-1',
      series: 'PO',
      typed,
      used,
    })

  test('come from the sequence when left blank, and keep a typed one', async () => {
    const sequences = new InMemoryDocumentSequenceRepository()
    expect(await numberFor(sequences, ' ')).toBe('PO-0001')
    expect(await numberFor(sequences, '')).toBe('PO-0002')
    expect(await numberFor(sequences, ' MY-7 ')).toBe('MY-7')
  })

  test('skip a number that was typed by hand before', async () => {
    const sequences = new InMemoryDocumentSequenceRepository()
    expect(await numberFor(sequences, '', ['PO-0001'])).toBe('PO-0002')
  })

  test('refuse a typed number that is already used', async () => {
    const sequences = new InMemoryDocumentSequenceRepository()
    await expect(numberFor(sequences, 'PO-9', ['PO-9'])).rejects.toThrow(
      'PO-9 is already used',
    )
  })
})

describe('cancelPurchaseOrder', () => {
  async function orderIn(repository: InMemoryPurchaseOrderRepository) {
    return createPurchaseOrder(repository, {
      companyId,
      supplierId: 's',
      orderNumber: 'PO-1',
      orderDate: '2026-12-01',
      lines: [
        {
          itemId: 'i',
          description: 'Cover',
          quantity: '1',
          unit: 'PCS',
          rate: '10',
          gstRate: '18',
        },
      ],
    })
  }

  test('closes an open order for good', async () => {
    const repository = new InMemoryPurchaseOrderRepository()
    const order = await orderIn(repository)
    await cancelPurchaseOrder(repository, companyId, order.id)
    expect((await repository.findById(companyId, order.id))?.status).toBe(
      'cancelled',
    )
    await expect(
      cancelPurchaseOrder(repository, companyId, order.id),
    ).rejects.toThrow('Only an open order can be cancelled')
  })

  test('does not reach another company', async () => {
    const repository = new InMemoryPurchaseOrderRepository()
    const order = await orderIn(repository)
    await expect(
      cancelPurchaseOrder(repository, 'company-2', order.id),
    ).rejects.toThrow()
  })
})
