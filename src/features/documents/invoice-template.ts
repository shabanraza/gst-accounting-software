export const INVOICE_TEMPLATES = [
  'classic',
  'modern',
  'compact',
  'thermal',
] as const

export type InvoiceTemplate = (typeof INVOICE_TEMPLATES)[number]

export const DEFAULT_INVOICE_TEMPLATE: InvoiceTemplate = 'classic'

export const INVOICE_TEMPLATE_LABELS: Record<InvoiceTemplate, string> = {
  classic: 'Classic',
  modern: 'Modern',
  compact: 'Compact',
  thermal: 'Thermal 80mm',
}

export function parseInvoiceTemplate(value: unknown): InvoiceTemplate {
  return (
    INVOICE_TEMPLATES.find((template) => template === value) ??
    DEFAULT_INVOICE_TEMPLATE
  )
}
