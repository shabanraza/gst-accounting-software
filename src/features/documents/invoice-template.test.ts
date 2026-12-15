import { describe, expect, test } from 'vitest'

import {
  INVOICE_TEMPLATES,
  INVOICE_TEMPLATE_LABELS,
  parseInvoiceTemplate,
} from '#/features/documents/invoice-template.ts'

describe('parseInvoiceTemplate', () => {
  test.each(INVOICE_TEMPLATES)('keeps the known template %s', (template) => {
    expect(parseInvoiceTemplate(template)).toBe(template)
  })

  test.each([undefined, null, '', 'fancy', 'CLASSIC', 3, {}])(
    'falls back to classic for %j',
    (value) => {
      expect(parseInvoiceTemplate(value)).toBe('classic')
    },
  )

  test('every template has a label', () => {
    expect(INVOICE_TEMPLATE_LABELS.thermal).toBe('Thermal 80mm')
    for (const template of INVOICE_TEMPLATES) {
      expect(INVOICE_TEMPLATE_LABELS[template]).toBeTruthy()
    }
  })
})
