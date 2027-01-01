import type { InvoiceTemplate } from '#/features/documents/invoice-template.ts'

export type VoucherPrintPartyInfo = {
  name: string
  gstin: string | null
  stateCode: string
  pan?: string
  billingAddress?: string
  shippingAddress?: string
  contactPhone?: string
  contactEmail?: string
}

export type VoucherPrintCompanyInfo = {
  legalName: string
  tradeName: string
  gstin: string | null
  stateCode: string
  addressLine1?: string
  addressLine2?: string
  city?: string
  pincode?: string
  pan?: string
  contactPhone?: string
  contactEmail?: string
  bankName?: string
  bankAccountNumber?: string
  bankIfsc?: string
  authorizedSignatory?: string
  /** Data URL of the signature picture. */
  signatureImage?: string
  logoUrl?: string
  invoiceTerms?: string
  upiId?: string
  /** The company's default invoice layout. */
  invoiceTemplate?: InvoiceTemplate
}

export type VoucherPrintLine = {
  serial: number
  description: string
  hsnCode: string
  quantity: string
  unit: string
  rate: string
  discountAmount: string
  taxableAmount: string
  gstRate: string
  gstAmount: string
  cgstRate: string
  cgstAmount: string
  sgstRate: string
  sgstAmount: string
  igstRate: string
  igstAmount: string
  lineTotal: string
}

export type VoucherPrintHsnRow = {
  hsnCode: string
  gstRate: string
  taxableAmount: string
  cgstAmount: string
  sgstAmount: string
  igstAmount: string
  totalTax: string
}

export type VoucherPrintDocument = {
  kind: 'sales' | 'purchase'
  /** A cancelled bill prints as such, with nothing paid or due. */
  cancelled?: boolean
  title: string
  documentNumber: string
  documentDate: string
  dueDate?: string
  poReference?: string
  transportMode?: string
  vehicleNo?: string
  lrNumber?: string
  challanRef?: string
  paymentMode?: string
  /** How a sale was paid, e.g. "Cash + UPI". */
  paymentSummary?: string
  /** Each payment taken with the bill, already labelled. */
  payments?: Array<{ label: string; amount: string }>
  narration: string
  company: VoucherPrintCompanyInfo
  party: VoucherPrintPartyInfo
  partyLabel: string
  placeOfSupplyLabel: string
  reverseCharge: boolean
  isInterState: boolean
  isBillOfSupply: boolean
  /** Rule 46 wording on an export invoice; null on domestic documents. */
  exportDeclaration: string | null
  copyLabel: string
  /** Layout the company prints with by default. */
  invoiceTemplate: InvoiceTemplate
  lines: Array<VoucherPrintLine>
  hsnSummary: Array<VoucherPrintHsnRow>
  freight: string
  packing: string
  roundOff: string
  billDiscount: string
  taxableAmount: string
  totalCgst: string
  totalSgst: string
  totalIgst: string
  totalGstAmount: string
  totalAmount: string
  /** TCS added to, or TDS taken off, the total. */
  withholding?: { label: string; amount: string; less: boolean }
  amountInWords: string
  outstandingAmount: string
  /** `upi://pay` link for the amount still due; absent when nothing is payable. */
  upiUri?: string
  /** Set on quotations and orders, which are not payable. */
  order?: { numberLabel: string; dueLabel: string }
}
