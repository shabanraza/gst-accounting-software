import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, test } from 'vitest'

import { VoucherDocumentPaper } from '#/features/documents/components/voucher-document-paper.tsx'
import { INVOICE_TEMPLATES } from '#/features/documents/invoice-template.ts'
import { buildVoucherPrintDocument } from '#/features/documents/voucher-print-builder.ts'

import type { InvoiceTemplate } from '#/features/documents/invoice-template.ts'

const company = {
  legalName: 'Shaban Textiles Private Limited',
  tradeName: 'Shaban Textiles',
  gstin: '27ABCDE1234F1Z5',
  stateCode: '27',
  addressLine1: 'Shop 4, Station Road',
  city: 'Pune',
  pincode: '411001',
  pan: 'ABCDE1234F',
  contactPhone: '9800000000',
  bankName: 'HDFC Bank',
  bankAccountNumber: '000111222333',
  bankIfsc: 'HDFC0000001',
  authorizedSignatory: 'Mohammad Shaban',
  invoiceTerms: 'Pay within 15 days of invoice.',
  upiId: 'shaban@okhdfc',
}

const party = {
  name: 'Verma Traders',
  gstin: '29AAAAA0000A1Z5',
  stateCode: '29',
  billingAddress: '12 MG Road, Bengaluru',
}

const rawLines = [
  {
    description: 'Cotton shirt',
    hsnCode: '6205',
    quantity: '10',
    unit: 'PCS',
    rate: '500.00',
    discountAmount: '0.00',
    taxableAmount: '5000.00',
    gstRate: '12',
    gstAmount: '600.00',
    lineTotal: '5600.00',
  },
]

function build(overrides: Record<string, unknown> = {}) {
  return buildVoucherPrintDocument({
    kind: 'sales',
    title: 'Tax Invoice',
    documentNumber: 'INV-2026-0042',
    documentDate: '2026-04-10',
    dueDate: '2026-04-25',
    narration: 'Spring order',
    company,
    party,
    partyLabel: 'Billed to',
    placeOfSupplyCode: '27',
    reverseCharge: false,
    rawLines,
    freight: '0.00',
    packing: '0.00',
    roundOff: '0.00',
    billDiscount: '0.00',
    taxableAmount: '5000.00',
    totalGstAmount: '600.00',
    totalAmount: '5600.00',
    outstandingAmount: '5600.00',
    upiUri: 'upi://pay?pa=shaban@okhdfc&pn=Shaban&am=5600.00&cu=INR',
    ...overrides,
  })
}

const render = (template: InvoiceTemplate, document = build()) =>
  renderToStaticMarkup(
    <VoucherDocumentPaper
      document={document}
      printId="paper-test"
      template={template}
    />,
  )

describe.each(INVOICE_TEMPLATES)('%s template', (template) => {
  test('prints the legal elements of an intra-state tax invoice', () => {
    const html = render(template)
    expect(html).toContain('id="paper-test"')
    expect(html).toContain('data-invoice-paper')
    expect(html).toContain('INV-2026-0042')
    expect(html).toContain('Shaban Textiles Private Limited')
    expect(html).toContain('Verma Traders')
    expect(html).toContain('27ABCDE1234F1Z5')
    expect(html).toContain('29AAAAA0000A1Z5')
    expect(html).toContain('6205')
    expect(html).toContain('CGST')
    expect(html).toContain('SGST')
    expect(html).not.toContain('IGST')
    expect(html).toContain('5,600.00')
    expect(html).toContain('Five Thousand Six Hundred')
    expect(html).toContain('HDFC0000001')
    expect(html).toContain('Pay within 15 days of invoice.')
    expect(html).toContain('Mohammad Shaban')
    expect(html).toContain('<svg')
    expect(html).toContain('Reverse Charge: No')
  })

  test('prints the uploaded signature above the signatory', () => {
    const signatureImage = 'data:image/png;base64,AAAA'
    const html = render(
      template,
      build({ company: { ...company, signatureImage } }),
    )
    expect(html.indexOf(signatureImage)).toBeGreaterThan(-1)
    expect(html.indexOf(signatureImage)).toBeLessThan(
      html.indexOf('Authorised Signatory'),
    )
    expect(render(template)).not.toContain('alt="Signature"')
  })

  test('prints IGST for an inter-state supply', () => {
    const html = render(template, build({ placeOfSupplyCode: '29' }))
    expect(html).toContain('IGST')
    expect(html).not.toContain('CGST')
  })

  test('prints the export declaration when set', () => {
    const html = render(
      template,
      build({ placeOfSupplyCode: '96', totalGstAmount: '0.00' }),
    )
    expect(html).toContain('WITHOUT PAYMENT')
  })

  test('a bill of supply has no GST columns or tax lines', () => {
    const html = render(
      template,
      build({
        isBillOfSupply: true,
        title: 'Bill of Supply',
        totalGstAmount: '0.00',
      }),
    )
    expect(html).toContain('Bill of Supply')
    expect(html).not.toMatch(/CGST|SGST|IGST|Taxable|Reverse Charge/)
  })
})

describe('thermal template', () => {
  test('is a narrow receipt with its own page size', () => {
    const html = render('thermal')
    expect(html).toContain('80mm')
    expect(html).toContain('@page')
    expect(html).not.toContain('210mm')
  })
})

describe('classic template', () => {
  test('is the default', () => {
    const html = renderToStaticMarkup(
      <VoucherDocumentPaper document={build()} />,
    )
    expect(html).toBe(
      renderToStaticMarkup(
        <VoucherDocumentPaper document={build()} template="classic" />,
      ),
    )
    expect(html).toContain('max-w-[210mm]')
  })
})

describe('print document', () => {
  test('carries the company default template, classic when unknown', () => {
    expect(
      build({ company: { ...company, invoiceTemplate: 'modern' } })
        .invoiceTemplate,
    ).toBe('modern')
    expect(build().invoiceTemplate).toBe('classic')
  })
})

describe('what the default layout leaves off', () => {
  test('a cancelled bill shows nothing paid or due', () => {
    const html = render('classic', build({ cancelled: true }))
    expect(html).toContain('Cancelled')
    expect(html).not.toMatch(/Balance|Received/)
  })

  test('quantities in different units are not added together', () => {
    const html = render(
      'classic',
      build({
        rawLines: [rawLines[0], { ...rawLines[0], unit: 'KG', quantity: '2' }],
      }),
    )
    expect(html).toContain('10 PCS · 2 KG')
  })
})
