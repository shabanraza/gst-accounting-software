import { ClassicVoucher } from '#/features/documents/components/voucher-template-classic.tsx'
import { CompactVoucher } from '#/features/documents/components/voucher-template-compact.tsx'
import { ModernVoucher } from '#/features/documents/components/voucher-template-modern.tsx'
import { ThermalVoucher } from '#/features/documents/components/voucher-template-thermal.tsx'

import type { InvoiceTemplate } from '#/features/documents/invoice-template.ts'
import type { VoucherPrintDocument } from '#/features/documents/voucher-print-types.ts'

type VoucherDocumentPaperProps = {
  document: VoucherPrintDocument
  printId?: string
  className?: string
  /** Layout to render; defaults to the classic GST table. */
  template?: InvoiceTemplate
}

export function VoucherDocumentPaper({
  document,
  printId = 'voucher-print-root',
  className,
  template = 'classic',
}: VoucherDocumentPaperProps) {
  const props = { document, printId, className }
  switch (template) {
    case 'modern':
      return <ModernVoucher {...props} />
    case 'compact':
      return <CompactVoucher {...props} />
    case 'thermal':
      return <ThermalVoucher {...props} />
    default:
      return <ClassicVoucher {...props} />
  }
}
