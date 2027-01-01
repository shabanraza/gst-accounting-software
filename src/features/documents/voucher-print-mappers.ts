import {
  resolvePartyBillingAddress,
  resolvePartyShippingAddress,
} from '#/features/parties/party-address.ts'

import type { CompanyRecord } from '#/features/companies/company-service.ts'
import type { InvoicePartySnapshot } from '#/features/gst/tax-invoice-compliance.ts'
import type { PartyRecord } from '#/features/parties/party-service.ts'
import type {
  VoucherPrintCompanyInfo,
  VoucherPrintPartyInfo,
} from '#/features/documents/voucher-print-types.ts'

export function toPrintCompany(
  company: CompanyRecord,
): VoucherPrintCompanyInfo {
  return {
    legalName: company.legalName,
    tradeName: company.tradeName,
    gstin: company.gstin,
    stateCode: company.stateCode,
    addressLine1: company.addressLine1,
    addressLine2: company.addressLine2,
    city: company.city,
    pincode: company.pincode,
    pan: company.pan,
    contactPhone: company.contactPhone,
    contactEmail: company.contactEmail,
    bankName: company.bankName,
    bankAccountNumber: company.bankAccountNumber,
    bankIfsc: company.bankIfsc,
    authorizedSignatory: company.authorizedSignatory,
    signatureImage: company.signatureImage,
    logoUrl: company.logoUrl,
    invoiceTerms: company.invoiceTerms,
    upiId: company.upiId,
    invoiceTemplate: company.invoiceTemplate,
  }
}

export function toPrintParty(party: PartyRecord): VoucherPrintPartyInfo {
  return {
    name: party.name,
    gstin: party.gstin,
    stateCode: party.stateCode,
    pan: party.pan,
    billingAddress: resolvePartyBillingAddress(party),
    shippingAddress: resolvePartyShippingAddress(party),
    contactPhone: party.contactPhone,
    contactEmail: party.contactEmail,
  }
}

/** The party with the phone and addresses the bill was made with. */
export function printedParty(
  party: VoucherPrintPartyInfo,
  bill: Pick<
    InvoicePartySnapshot,
    | 'partyPhoneSnapshot'
    | 'partyBillingAddressSnapshot'
    | 'partyShippingAddressSnapshot'
  >,
): VoucherPrintPartyInfo {
  return {
    ...party,
    contactPhone: bill.partyPhoneSnapshot || party.contactPhone,
    billingAddress: bill.partyBillingAddressSnapshot || party.billingAddress,
    shippingAddress: bill.partyShippingAddressSnapshot || party.shippingAddress,
  }
}
