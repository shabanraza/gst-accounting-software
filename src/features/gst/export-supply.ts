/**
 * Supplies to customers outside India. They are zero rated: either without tax
 * under a bond or Letter of Undertaking, or with IGST paid and claimed back.
 */

/** GST portal code for "Foreign Country" as a place of supply. */
export const EXPORT_STATE_CODE = '96'

export function isExportSupply(placeOfSupply: string | null | undefined) {
  return (placeOfSupply ?? '').trim() === EXPORT_STATE_CODE
}

/** The wording CGST Rule 46 requires on an export invoice. */
export function exportEndorsement(totalGstAmount: string) {
  const tax =
    Number(totalGstAmount) > 0
      ? 'ON PAYMENT OF INTEGRATED TAX'
      : 'UNDER BOND OR LETTER OF UNDERTAKING WITHOUT PAYMENT OF INTEGRATED TAX'
  return `SUPPLY MEANT FOR EXPORT/SUPPLY TO SEZ UNIT OR SEZ DEVELOPER FOR AUTHORISED OPERATIONS ${tax}`
}
