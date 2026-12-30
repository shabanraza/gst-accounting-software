import { describe, expect, it } from 'vitest'

import { buildOrderPrintDocument } from '#/features/documents/order-print-service.ts'

const company = {
  legalName: 'Asha Mobiles',
  tradeName: '',
  gstin: '24AAAAA0000A1Z5',
  stateCode: '24',
  bankName: 'SBI',
  invoiceTerms: 'Our terms',
}
const order = {
  number: 'QT-0001',
  date: '2026-12-30',
  dueDate: '2027-01-15',
  narration: '',
  lines: [
    {
      itemId: 'i',
      description: 'Phone cover',
      note: 'Black',
      quantity: '2',
      unit: 'PCS',
      rate: '100',
      gstRate: '18',
      discountPercent: '10',
    },
  ],
}
const party = { name: 'Ravi', gstin: null, stateCode: '24' }

describe('buildOrderPrintDocument', () => {
  it('prints a quotation with its GST, validity and no payment due', () => {
    const document = buildOrderPrintDocument({
      type: 'quotation',
      order,
      company,
      party,
      hsnCode: () => '8517',
    })
    expect(document).toMatchObject({
      title: 'Quotation',
      dueDate: '2027-01-15',
      order: { numberLabel: 'Quotation no.', dueLabel: 'Valid until' },
      totalAmount: '212.40',
      totalCgst: '16.20',
      isBillOfSupply: false,
    })
    expect(document.lines[0].description).toBe('Phone cover\nBlack')
    expect(document.lines[0].hsnCode).toBe('8517')
  })

  it('keeps our bank details and sale terms off a purchase order', () => {
    const document = buildOrderPrintDocument({
      type: 'purchase_order',
      order,
      company,
      party,
      hsnCode: () => '',
    })
    expect(document.company.bankName).toBeUndefined()
    expect(document.company.invoiceTerms).not.toBe('Our terms')
    expect(document.partyLabel).toBe('Supplier')
  })
})
