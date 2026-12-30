import { describe, expect, test } from 'vitest'

import {
  eWayBillStatusBadgeIntent,
  reverseChargeBadgeIntent,
  recurringInvoiceBadgeIntent,
  ageingBucketBadgeIntent,
  ageingBucketChartColor,
  auditActionBadgeIntent,
  bankReconciliationBadgeIntent,
  paymentStatusBadgeIntent,
  paymentVoucherStatusBadgeIntent,
  periodChangeBadgeIntent,
  toolCheckBadgeIntent,
} from '#/lib/badge-intent.ts'

describe('paymentStatusBadgeIntent', () => {
  test('Paid is success green', () => {
    expect(paymentStatusBadgeIntent('Paid')).toBe('success')
  })

  test('Part paid is warning amber', () => {
    expect(paymentStatusBadgeIntent('Part paid')).toBe('warning')
  })

  test('Pending is warning amber (industry waiting signal, not info blue)', () => {
    expect(paymentStatusBadgeIntent('Pending')).toBe('warning')
  })
})

describe('paymentVoucherStatusBadgeIntent', () => {
  test('posted is success, cancelled is destructive', () => {
    expect(paymentVoucherStatusBadgeIntent('posted')).toBe('success')
    expect(paymentVoucherStatusBadgeIntent('cancelled')).toBe('destructive')
  })
})

describe('ageingBucketBadgeIntent', () => {
  test('escalates from healthy current through amber to overdue red', () => {
    expect(ageingBucketBadgeIntent('not-due')).toBe('success')
    expect(ageingBucketBadgeIntent('1-30')).toBe('warning')
    expect(ageingBucketBadgeIntent('31-60')).toBe('inventory')
    expect(ageingBucketBadgeIntent('61-90')).toBe('destructive')
    expect(ageingBucketBadgeIntent('90+')).toBe('destructive')
  })
})

describe('ageingBucketChartColor', () => {
  test('maps each bucket to a risk-scale CSS variable, never GST purple', () => {
    expect(ageingBucketChartColor('not-due')).toBe('var(--success)')
    expect(ageingBucketChartColor('1-30')).toBe('var(--warning)')
    expect(ageingBucketChartColor('31-60')).toBe('var(--inventory)')
    expect(ageingBucketChartColor('61-90')).toBe(
      'color-mix(in oklch, var(--inventory), var(--destructive))',
    )
    expect(ageingBucketChartColor('90+')).toBe('var(--destructive)')

    for (const bucket of [
      'not-due',
      '1-30',
      '31-60',
      '61-90',
      '90+',
    ] as const) {
      expect(ageingBucketChartColor(bucket)).not.toMatch(/gst|chart-3/i)
    }
  })
})

describe('toolCheckBadgeIntent', () => {
  test('maps check outcomes to status colours', () => {
    expect(toolCheckBadgeIntent('pass')).toBe('success')
    expect(toolCheckBadgeIntent('action')).toBe('warning')
    expect(toolCheckBadgeIntent('fail')).toBe('destructive')
    expect(toolCheckBadgeIntent('info')).toBe('info')
  })
})

describe('auditActionBadgeIntent', () => {
  test('cancellations and removals are destructive, everything else neutral', () => {
    expect(auditActionBadgeIntent('sales_invoice.cancelled')).toBe(
      'destructive',
    )
    expect(auditActionBadgeIntent('team_member.removed')).toBe('destructive')
    expect(auditActionBadgeIntent('party.updated')).toBe('neutral')
    expect(auditActionBadgeIntent('sales_invoice.posted')).toBe('neutral')
  })
})

describe('bankReconciliationBadgeIntent', () => {
  test('matched is success, books-only is warning, statement-only is quiet', () => {
    expect(bankReconciliationBadgeIntent('matched')).toBe('success')
    expect(bankReconciliationBadgeIntent('unmatched_book')).toBe('warning')
    expect(bankReconciliationBadgeIntent('unmatched_statement')).toBe(
      'secondary',
    )
  })
})

describe('periodChangeBadgeIntent', () => {
  test('a judged rise is success and a judged fall is destructive', () => {
    expect(periodChangeBadgeIntent({ direction: 'up' })).toBe('success')
    expect(periodChangeBadgeIntent({ direction: 'down' })).toBe('destructive')
  })

  test('a change that is not judged good or bad stays neutral', () => {
    expect(periodChangeBadgeIntent({ direction: 'up', judged: false })).toBe(
      'secondary',
    )
  })
})

describe('recurringInvoiceBadgeIntent', () => {
  test('due is info, running is success, paused is warning, ended is neutral', () => {
    expect(recurringInvoiceBadgeIntent({ status: 'active', due: true })).toBe(
      'info',
    )
    expect(recurringInvoiceBadgeIntent({ status: 'active', due: false })).toBe(
      'success',
    )
    expect(recurringInvoiceBadgeIntent({ status: 'paused', due: true })).toBe(
      'warning',
    )
    expect(recurringInvoiceBadgeIntent({ status: 'ended', due: false })).toBe(
      'neutral',
    )
  })
})

describe('eWayBillStatusBadgeIntent', () => {
  test('flags a missing e-way bill as a warning and a recorded one as neutral', () => {
    expect(eWayBillStatusBadgeIntent('due')).toBe('warning')
    expect(eWayBillStatusBadgeIntent('recorded')).toBe('neutral')
  })
})

test('marks reverse charge purchases with the GST intent', () => {
  expect(reverseChargeBadgeIntent()).toBe('gst')
})
