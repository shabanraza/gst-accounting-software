import { describe, expect, test } from 'vitest'

import { stateLabel as formStateLabel } from '#/features/app-shell/data/india-masters.ts'
import { stateLabel as printStateLabel } from '#/features/documents/gst-invoice-format.ts'
import { buildVoucherPrintDocument } from '#/features/documents/voucher-print-builder.ts'
import {
  exportEndorsement,
  isExportSupply,
} from '#/features/gst/export-supply.ts'
import {
  buildGstr1Json,
  buildGstr1Report,
} from '#/features/gst/gstr1-report-service.ts'
import { buildGstr3bReport } from '#/features/gst/gstr3b-report-service.ts'
import { STATE_OPTIONS } from '#/features/tools/components/tool-fields.tsx'
import { gstinError } from '#/features/tools/gstin-service.ts'

import type { GstReportDocument } from '#/features/gst/gst-report-types.ts'

const underLut: GstReportDocument = {
  id: 'inv-1',
  companyId: 'company-1',
  documentType: 'sales_invoice',
  documentDate: '2026-12-10',
  partyGstin: null,
  partyName: 'Dubai Buyer',
  placeOfSupply: '96',
  supplyType: 'inter_state',
  taxableAmount: '150000.00',
  cgstAmount: '0.00',
  sgstAmount: '0.00',
  igstAmount: '0.00',
  totalGstAmount: '0.00',
  totalAmount: '150000.00',
  invoiceNumber: 'INV-1',
  rateLines: [
    { gstRate: '0.00', taxableAmount: '150000.00', gstAmount: '0.00' },
  ],
}

const withTax: GstReportDocument = {
  ...underLut,
  id: 'inv-2',
  invoiceNumber: 'INV-2',
  taxableAmount: '1000.00',
  igstAmount: '50.00',
  totalGstAmount: '50.00',
  totalAmount: '1050.00',
  rateLines: [
    { gstRate: '5.00', taxableAmount: '1000.00', gstAmount: '50.00' },
  ],
}

const exportNote: GstReportDocument = {
  ...withTax,
  id: 'cn-1',
  documentType: 'credit_note',
  invoiceNumber: 'CN-1',
  originalInvoice: {
    invoiceNumber: 'INV-2',
    documentDate: '2026-12-10',
    totalAmount: '1050.00',
  },
}

function period(documents: Array<GstReportDocument>) {
  return {
    companyId: 'company-1',
    periodStart: '2026-12-01',
    periodEnd: '2026-12-31',
    documents,
  }
}

describe('export supplies', () => {
  test('are those with place of supply outside India', () => {
    expect(isExportSupply('96')).toBe(true)
    expect(isExportSupply('27')).toBe(false)
  })

  test('carry the invoice wording for the tax position', () => {
    expect(exportEndorsement('0.00')).toBe(
      'SUPPLY MEANT FOR EXPORT/SUPPLY TO SEZ UNIT OR SEZ DEVELOPER FOR AUTHORISED OPERATIONS UNDER BOND OR LETTER OF UNDERTAKING WITHOUT PAYMENT OF INTEGRATED TAX',
    )
    expect(exportEndorsement('50.00')).toBe(
      'SUPPLY MEANT FOR EXPORT/SUPPLY TO SEZ UNIT OR SEZ DEVELOPER FOR AUTHORISED OPERATIONS ON PAYMENT OF INTEGRATED TAX',
    )
  })

  test('are named on forms and printed documents', () => {
    expect(formStateLabel('96')).toBe('Outside India (export) (96)')
    expect(printStateLabel('96')).toContain('Foreign Country')
  })

  test('do not make 96 a valid GSTIN state', () => {
    expect(gstinError('96AAPFU0939F1Z0')).toBe('GSTIN state code is not valid.')
  })
})

describe('exports in GSTR-1', () => {
  test('go to Table 6A, not the B2C tables', () => {
    const report = buildGstr1Report(period([underLut, withTax]))

    expect(report.exports.map((line) => line.invoiceNumber)).toEqual([
      'INV-1',
      'INV-2',
    ])
    expect(report.b2cl).toEqual([])
    expect(report.b2cs).toEqual([])
    expect(report.totalTaxableValue).toBe('151000.00')
  })

  test('are split by whether tax was paid in the portal file', () => {
    const json = JSON.parse(
      buildGstr1Json(
        buildGstr1Report(period([underLut, withTax])),
        '27AAPFU0939F1ZV',
      ),
    )

    expect(json.exp).toEqual([
      {
        exp_typ: 'WPAY',
        inv: [
          {
            inum: 'INV-2',
            idt: '10-12-2026',
            val: 1050,
            itms: [{ txval: 1000, rt: 5, iamt: 50, csamt: 0 }],
          },
        ],
      },
      {
        exp_typ: 'WOPAY',
        inv: [
          {
            inum: 'INV-1',
            idt: '10-12-2026',
            val: 150000,
            itms: [{ txval: 150000, rt: 0, iamt: 0, csamt: 0 }],
          },
        ],
      },
    ])
  })

  test('report a credit note on an export as an export note', () => {
    const report = buildGstr1Report(period([withTax, exportNote]))
    const json = JSON.parse(buildGstr1Json(report, '27AAPFU0939F1ZV'))

    expect(report.b2cs).toEqual([])
    expect(json.cdnur).toHaveLength(1)
    expect(json.cdnur[0]).toMatchObject({ typ: 'EXPWP', nt_num: 'CN-1' })
    expect(json.cdnur[0]).not.toHaveProperty('pos')
    expect(report.totalTaxableValue).toBe('0.00')
  })
})

describe('exports in GSTR-3B', () => {
  test('are zero rated supplies in 3.1(b)', () => {
    const report = buildGstr3bReport(period([underLut, withTax]))

    expect(report.zeroRatedSupplies).toEqual({
      taxableValue: '151000.00',
      igst: '50.00',
    })
    expect(report.outwardTaxableSupplies.taxableValue).toBe('0.00')
    expect(report.outwardTaxableSupplies.igst).toBe('0.00')
    expect(report.nilRatedExemptValue).toBe('0.00')
    expect(report.outputGst).toBe('50.00')
  })
})

describe('printed export invoice', () => {
  const input = {
    kind: 'sales' as const,
    company: { stateCode: '27' },
    party: { stateCode: '96' },
    placeOfSupplyCode: '96',
    rawLines: [],
    totalGstAmount: '0.00',
    totalAmount: '100.00',
  }
  const build = (overrides: object) =>
    buildVoucherPrintDocument({
      ...input,
      ...overrides,
    } as unknown as Parameters<typeof buildVoucherPrintDocument>[0])

  test('carries the export wording', () => {
    expect(build({}).exportDeclaration).toContain('WITHOUT PAYMENT')
    expect(build({ totalGstAmount: '18.00' }).exportDeclaration).toContain(
      'ON PAYMENT OF INTEGRATED TAX',
    )
  })

  test('has none for domestic sales or a bill of supply', () => {
    expect(build({ placeOfSupplyCode: '29' }).exportDeclaration).toBeNull()
    expect(build({ isBillOfSupply: true }).exportDeclaration).toBeNull()
  })
})

test('the public tools do not offer a foreign country as a state', () => {
  expect(STATE_OPTIONS.some((state) => state.code === '96')).toBe(false)
})
