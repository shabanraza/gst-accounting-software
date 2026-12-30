import { describe, expect, it } from 'vitest'

import { buildVoucherHistory } from '#/features/documents/voucher-history.ts'

import type { PaymentVoucherRecord } from '#/features/payments/payment-voucher-service.ts'
import type { CreditDebitNoteRecord } from '#/features/returns/credit-debit-note-service.ts'

const allocation = (documentId: string, amount: string) => ({
  documentId,
  amount,
})
const voucher = (overrides: object) =>
  ({
    id: 'v1',
    voucherNumber: 'RCPT-1',
    voucherDate: '2026-12-05',
    mode: 'upi',
    status: 'posted',
    createdAt: new Date('2026-12-05T10:00:00Z'),
    allocations: [allocation('inv-1', '40.00')],
    ...overrides,
  }) as unknown as PaymentVoucherRecord

describe('buildVoucherHistory', () => {
  const document = {
    id: 'inv-1',
    date: '2026-12-01',
    totalAmount: '100.00',
    createdAt: new Date('2026-12-01T10:00:00Z'),
    paidInCash: false,
  }

  it('lists what happened to one document, newest first', () => {
    const history = buildVoucherHistory(
      document,
      [
        voucher({}),
        voucher({
          id: 'v2',
          voucherNumber: 'RCPT-2',
          voucherDate: '2026-12-09',
          allocations: [allocation('inv-1', '10.25'), allocation('x', '5.00')],
        }),
        voucher({ id: 'v3', allocations: [allocation('x', '5.00')] }),
        voucher({ id: 'v4', status: 'cancelled' }),
      ],
      [
        {
          id: 'n1',
          noteNumber: 'CN-1',
          noteDate: '2026-12-07',
          totalAmount: '20.00',
          createdAt: new Date('2026-12-07T10:00:00Z'),
        } as CreditDebitNoteRecord,
      ],
    )
    expect(
      history.map(({ kind, amount, number }) => [kind, amount, number]),
    ).toEqual([
      ['payment', '10.25', 'RCPT-2'],
      ['return', '20.00', 'CN-1'],
      ['payment', '40.00', 'RCPT-1'],
      ['created', '100.00', null],
    ])
  })

  it('shows a cash sale as paid when it was made', () => {
    expect(
      buildVoucherHistory({ ...document, paidInCash: true }, [], []),
    ).toMatchObject([
      { kind: 'payment', amount: '100.00', mode: 'cash' },
      { kind: 'created' },
    ])
  })
})
