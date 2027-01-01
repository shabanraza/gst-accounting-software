import { formatIndianDate, stateLabel } from '#/features/documents/gst-invoice-format.ts'

import type { VoucherPrintDocument } from '#/features/documents/voucher-print-types.ts'

export type VoucherTemplateProps = {
  document: VoucherPrintDocument
  printId: string
  className?: string
}

export const DEFAULT_INVOICE_TERMS =
  'Goods once sold will not be taken back. Interest @18% p.a. on overdue bills. Subject to local jurisdiction.'

export function companyAddressLines(
  company: VoucherPrintDocument['company'],
): Array<string> {
  const cityLine = [company.city, company.pincode].filter(Boolean).join(' - ')
  return [company.addressLine1, company.addressLine2, cityLine].filter(
    (line): line is string => Boolean(line && line.trim()),
  )
}

export function companyContactLine(
  company: VoucherPrintDocument['company'],
): string {
  return [company.contactPhone, company.contactEmail]
    .filter(Boolean)
    .join(' · ')
}

export function paymentModeLabel(document: VoucherPrintDocument): string {
  if (document.paymentSummary) return document.paymentSummary
  if (!document.paymentMode) return '—'
  return document.paymentMode === 'cash' ? 'Cash' : 'Credit'
}

/** PO, challan and transport details on one line; empty when none are set. */
export function referencesLine(document: VoucherPrintDocument): string {
  return [
    document.poReference ? `PO/Ref: ${document.poReference}` : null,
    document.challanRef ? `Challan: ${document.challanRef}` : null,
    document.transportMode ? `Transport: ${document.transportMode}` : null,
    document.vehicleNo ? `Vehicle: ${document.vehicleNo}` : null,
    document.lrNumber ? `LR/AWB: ${document.lrNumber}` : null,
  ]
    .filter(Boolean)
    .join(' · ')
}

export function invoiceTermsText(
  company: VoucherPrintDocument['company'],
): string {
  return company.invoiceTerms?.trim() || DEFAULT_INVOICE_TERMS
}

export function PartyAddressBlock({
  title,
  name,
  address,
  gstin,
  pan,
  stateCode,
  phone,
  email,
}: {
  title: string
  name: string
  address?: string
  gstin: string | null
  pan?: string
  stateCode: string
  phone?: string
  email?: string
}) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-[10px] font-semibold uppercase">{title}</p>
      <p className="font-semibold">M/s {name}</p>
      {address ? (
        <p className="whitespace-pre-line">{address}</p>
      ) : (
        <p className="italic text-neutral-600">Address not recorded</p>
      )}
      <p>
        GSTIN/UIN: {gstin ?? 'Unregistered'}
        {pan ? ` · PAN: ${pan}` : ''}
      </p>
      <p>State: {stateLabel(stateCode) || stateCode}</p>
      {phone || email ? (
        <p>{[phone, email].filter(Boolean).join(' · ')}</p>
      ) : null}
    </div>
  )
}

/** The name of the document's number: an invoice's unless it says otherwise. */
export function numberLabel(document: VoucherPrintDocument) {
  return document.order?.numberLabel ?? 'Invoice No.'
}

/** The second date of a document, with its name. */
export function dueDateLine(document: VoucherPrintDocument) {
  const date =
    document.dueDate || (document.order ? '' : document.documentDate)
  return {
    label: document.order?.dueLabel ?? 'Due Date',
    value: date ? formatIndianDate(date) : '—',
  }
}

/** The uploaded signature, just above the authorised signatory line. */
export function SignatureImage({ src }: { src: string | undefined }) {
  if (!src) return null
  return (
    <img
      alt="Signature"
      className="ml-auto h-12 max-w-40 object-contain object-right-bottom"
      src={src}
    />
  )
}
