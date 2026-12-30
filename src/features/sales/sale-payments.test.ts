import { describe, expect, test } from 'vitest'

import {
  addPaymentDraft,
  paymentDraftAmounts,
  paymentDraftInputs,
  paymentDraftsFrom,
  quickCashAmounts,
  settlePaymentDrafts,
  typePaymentAmount,
  resolveSalePayments,
  salePaymentSummary,
} from '#/features/sales/sale-payments.ts'

describe('resolveSalePayments', () => {
  test('gives change for extra cash and posts only the bill amount', () => {
    expect(
      resolveSalePayments('1180.00', [{ mode: 'cash', amount: '2000' }]),
    ).toEqual({
      applied: [{ mode: 'cash', amount: '1180.00' }],
      received: '1180.00',
      due: '0.00',
      change: '820.00',
    })
  })

  test('takes the change out of cash, never out of UPI', () => {
    const split = resolveSalePayments('1180.00', [
      { mode: 'cash', amount: '1000' },
      { mode: 'upi', amount: '680' },
    ])
    expect(split.applied.map((row) => row.amount)).toEqual(['500.00', '680.00'])
    expect(split.change).toBe('500.00')
  })

  test('leaves the rest due on a part payment', () => {
    const part = resolveSalePayments('1180.00', [
      { mode: 'upi', amount: '100.10' },
      { mode: 'cash', amount: '0' },
    ])
    expect(part.applied).toHaveLength(1)
    expect(part).toMatchObject({
      received: '100.10',
      due: '1079.90',
      change: '0.00',
    })
  })

  test('refuses a UPI amount above the bill and a wrong amount', () => {
    expect(() =>
      resolveSalePayments('100.00', [{ mode: 'upi', amount: '100.01' }]),
    ).toThrow(/more than the bill/)
    expect(() =>
      resolveSalePayments('100.00', [{ mode: 'cash', amount: '-5' }]),
    ).toThrow(/valid Cash amount/)
  })
})

test('describes how a bill was paid', () => {
  const payment = (mode: 'cash' | 'upi', cancelled?: boolean) => ({
    mode,
    amount: '10.00',
    voucherId: mode,
    voucherNumber: mode,
    cancelled,
  })
  const credit = { paymentMode: 'credit', outstandingAmount: '0.00' } as const
  expect(salePaymentSummary({ ...credit, paymentMode: 'cash' })).toBe('Cash')
  expect(salePaymentSummary(credit)).toBe('Credit')
  expect(
    salePaymentSummary({
      ...credit,
      payments: [payment('cash'), payment('upi')],
    }),
  ).toBe('Cash + UPI')
  expect(
    salePaymentSummary({
      ...credit,
      outstandingAmount: '10.00',
      payments: [payment('cash', true), payment('upi')],
    }),
  ).toBe('UPI + Credit')
})

describe('payment lines on a form', () => {
  const cash = { key: 'a', mode: 'cash', amount: null } as const

  test('a single untouched line pays the whole bill', () => {
    expect(paymentDraftInputs('250.50', [cash])).toEqual([
      { mode: 'cash', amount: '250.50' },
    ])
  })

  test('a split adds up whichever line is typed first', () => {
    const two = addPaymentDraft([cash])
    expect(two[1]).toMatchObject({ mode: 'upi', amount: '' })
    const upiTyped = typePaymentAmount(two, two[1].key, '400')
    expect(paymentDraftAmounts('1000.00', upiTyped)).toEqual(['600.00', '400'])
    const cashTyped = typePaymentAmount(two, 'a', '700')
    expect(paymentDraftAmounts('1000.00', cashTyped)).toEqual(['700', '300.00'])
  })

  test('says what is due, what goes back, and what is wrong', () => {
    const typed = (mode: 'cash' | 'upi', amount: string) => [
      { key: 'a', mode, amount },
    ]
    expect(settlePaymentDrafts('100.00', typed('cash', '500'))).toMatchObject({
      change: '400.00',
      due: '0.00',
      error: null,
    })
    expect(settlePaymentDrafts('100.00', typed('cash', '0')).due).toBe('100.00')
    expect(settlePaymentDrafts('100.00', typed('upi', '500')).error).toMatch(
      /more than/,
    )
  })

  test('suggests the notes above the amount', () => {
    expect(quickCashAmounts('1184.00')).toEqual(['1190', '1200', '1500'])
    expect(quickCashAmounts('500.00')).toEqual(['1000'])
    expect(quickCashAmounts('0.00')).toEqual([])
  })
})

describe('editing the payments of a bill', () => {
  test('starts from the payments still standing', () => {
    const drafts = paymentDraftsFrom([
      {
        mode: 'upi',
        amount: '400.00',
        reference: 'UTR1',
        accountId: 'bank-ledger',
        voucherId: 'v1',
        voucherNumber: 'RCT-0001',
      },
      {
        mode: 'cash',
        amount: '100.00',
        accountId: 'cash-ledger',
        voucherId: 'v2',
        voucherNumber: 'RCT-0002',
        cancelled: true,
      },
    ])
    expect(paymentDraftInputs('1180.00', drafts)).toEqual([
      {
        mode: 'upi',
        amount: '400.00',
        reference: 'UTR1',
        accountId: 'bank-ledger',
      },
    ])
  })

  test('starts with one blank cash line when nothing was taken', () => {
    expect(paymentDraftInputs('1180.00', paymentDraftsFrom(null))).toEqual([])
  })
})
