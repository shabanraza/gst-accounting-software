/** GST Rule 46: at most 16 characters, letters, digits, hyphen and slash. */
export const INVOICE_NUMBER_MAX_LENGTH = 16

export class InvalidInvoiceNumberError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'InvalidInvoiceNumberError'
  }
}

const ALLOWED = /^[A-Za-z0-9/-]+$/

/** Validates a number typed by the user and returns it trimmed. */
export function parseInvoiceNumber(raw: string): string {
  const value = raw.trim()
  if (!value) {
    throw new InvalidInvoiceNumberError('Enter an invoice number.')
  }
  if (value.length > INVOICE_NUMBER_MAX_LENGTH) {
    throw new InvalidInvoiceNumberError(
      `An invoice number can have at most ${INVOICE_NUMBER_MAX_LENGTH} characters.`,
    )
  }
  if (!ALLOWED.test(value)) {
    throw new InvalidInvoiceNumberError(
      'Use only letters, digits, hyphen (-) and slash (/) in an invoice number.',
    )
  }
  return value
}
