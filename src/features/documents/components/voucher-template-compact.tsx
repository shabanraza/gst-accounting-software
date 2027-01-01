import { cn } from '#/lib/utils.ts'
import { formatInr } from '#/lib/format-inr.ts'
import {
  formatIndianDate,
  stateLabel,
} from '#/features/documents/gst-invoice-format.ts'
import { UpiQrCode } from '#/features/documents/components/upi-qr-code.tsx'
import {
  PartyAddressBlock,
  companyAddressLines,
  companyContactLine,
  dueDateLine,
  invoiceTermsText,
  numberLabel,
  paymentModeLabel,
  referencesLine,
  SignatureImage,
} from '#/features/documents/components/voucher-template-shared.tsx'

import type { VoucherTemplateProps } from '#/features/documents/components/voucher-template-shared.tsx'

const cell = 'border-b border-neutral-300 px-1 py-0.5 align-top'
const head =
  'border-y border-black px-1 py-0.5 text-left font-semibold uppercase'
const num = 'text-right tabular-nums'

export function CompactVoucher({
  document,
  printId,
  className,
}: VoucherTemplateProps) {
  const { company, party, isInterState, isBillOfSupply } = document
  const showTax = !isBillOfSupply
  const addressLine = companyAddressLines(company).join(', ')
  const contact = companyContactLine(company)
  const shipAddress = party.shippingAddress || party.billingAddress || ''
  const references = referencesLine(document)
  const taxParts: Array<[string, string]> = isInterState
    ? [['IGST', document.totalIgst]]
    : [
        ['CGST', document.totalCgst],
        ['SGST', document.totalSgst],
      ]
  const extras: Array<[string, string]> = [
    [
      'Freight',
      Number(document.freight) > 0 ? formatInr(document.freight) : '',
    ],
    [
      'Packing',
      Number(document.packing) > 0 ? formatInr(document.packing) : '',
    ],
    [
      'Bill Discount',
      Number(document.billDiscount) > 0
        ? `-${formatInr(document.billDiscount)}`
        : '',
    ],
    [
      'Round Off',
      Number(document.roundOff) !== 0 ? formatInr(document.roundOff) : '',
    ],
    [
      document.withholding?.label ?? 'TDS / TCS',
      document.withholding
        ? `${document.withholding.less ? '-' : ''}${formatInr(document.withholding.amount)}`
        : '',
    ],
  ]

  return (
    <div
      className={cn(
        'mx-auto flex min-h-[297mm] w-full max-w-[210mm] flex-col gap-2 bg-white p-[8mm] text-[9px] leading-tight text-black shadow-(--elevation-1) print:min-h-0 print:p-0 print:shadow-none',
        className,
      )}
      data-invoice-paper=""
      data-template="compact"
      id={printId}
    >
      <div className="flex items-start justify-between gap-3 border-b-2 border-black pb-1">
        <div className="flex min-w-0 items-start gap-2">
          {company.logoUrl ? (
            <img
              alt=""
              className="size-9 shrink-0 object-contain"
              src={company.logoUrl}
            />
          ) : null}
          <div className="min-w-0">
            <p className="text-[11px] font-bold uppercase">
              {company.legalName}
            </p>
            {company.tradeName && company.tradeName !== company.legalName ? (
              <p>{company.tradeName}</p>
            ) : null}
            <p>{addressLine || 'Company address not recorded'}</p>
            <p>
              GSTIN/UIN: {company.gstin ?? 'Unregistered'}
              {company.pan ? ` · PAN: ${company.pan}` : ''} · State:{' '}
              {stateLabel(company.stateCode) || company.stateCode}
            </p>
            {contact ? <p>{contact}</p> : null}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-xs font-bold uppercase tracking-wide">
            {document.title}
          </p>
          <p>{document.copyLabel}</p>
          <p className="font-semibold">
            {numberLabel(document)}: {document.documentNumber}
          </p>
          <p>Dated: {formatIndianDate(document.documentDate)}</p>
          <p>
            {dueDateLine(document).label}: {dueDateLine(document).value}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-[1fr_1fr_auto] gap-3">
        <PartyAddressBlock
          address={party.billingAddress}
          email={party.contactEmail}
          gstin={party.gstin}
          name={party.name}
          pan={party.pan}
          phone={party.contactPhone}
          stateCode={party.stateCode}
          title={document.partyLabel}
        />
        <PartyAddressBlock
          address={shipAddress}
          email={party.contactEmail}
          gstin={party.gstin}
          name={party.name}
          pan={party.pan}
          phone={party.contactPhone}
          stateCode={party.stateCode}
          title="Shipped to"
        />
        <div className="flex flex-col gap-0.5">
          <p>
            <span className="font-semibold uppercase">Place of Supply: </span>
            {document.placeOfSupplyLabel || '—'}
          </p>
          <p>
            <span className="font-semibold uppercase">Payment: </span>
            {paymentModeLabel(document)}
          </p>
          {references ? <p>{references}</p> : null}
        </div>
      </div>

      <table className="w-full border-collapse">
        <thead>
          <tr>
            <th className={head}>Item</th>
            <th className={head}>HSN/SAC</th>
            <th className={cn(head, num)}>Qty</th>
            <th className={cn(head, num)}>Rate</th>
            {showTax ? <th className={cn(head, num)}>Tax %</th> : null}
            <th className={cn(head, num)}>Amount</th>
          </tr>
        </thead>
        <tbody>
          {document.lines.map((line) => (
            <tr key={line.serial}>
              <td className={cn(cell, 'whitespace-pre-line')}>
                {line.serial}. {line.description}
              </td>
              <td className={cn(cell, 'font-mono')}>{line.hsnCode || '—'}</td>
              <td className={cn(cell, num)}>
                {line.quantity} {line.unit}
              </td>
              <td className={cn(cell, num)}>{formatInr(line.rate)}</td>
              {showTax ? (
                <td className={cn(cell, num)}>{line.gstRate}%</td>
              ) : null}
              <td className={cn(cell, num)}>{formatInr(line.lineTotal)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <div className="flex flex-col gap-0.5 border-b border-black pb-1">
        <p>
          <span className="font-semibold">
            {showTax ? 'Taxable Amount' : 'Sub Total'}:
          </span>{' '}
          {formatInr(document.taxableAmount)}
          {showTax
            ? taxParts.map(([label, value]) => (
                <span key={label}>
                  {' · '}
                  <span className="font-semibold">{label}:</span>{' '}
                  {formatInr(value)}
                </span>
              ))
            : null}
          {extras
            .filter(([, value]) => value)
            .map(([label, value]) => (
              <span key={label}>
                {' · '}
                <span className="font-semibold">{label}:</span> {value}
              </span>
            ))}
        </p>
        {showTax ? (
          <p>
            <span className="font-semibold">HSN/SAC Summary: </span>
            {document.hsnSummary
              .map((row) =>
                [
                  `${row.hsnCode} @ ${row.gstRate}% taxable ${formatInr(row.taxableAmount)}`,
                  isInterState
                    ? `IGST ${formatInr(row.igstAmount)}`
                    : `CGST ${formatInr(row.cgstAmount)}, SGST ${formatInr(row.sgstAmount)}`,
                  `tax ${formatInr(row.totalTax)}`,
                ].join(', '),
              )
              .join(' | ')}
          </p>
        ) : null}
        {document.reverseCharge ? (
          <p>
            Tax payable on reverse charge: {formatInr(document.totalGstAmount)}
          </p>
        ) : null}
        <p className="text-[11px] font-bold">
          Grand Total: {formatInr(document.totalAmount)}
          {document.order ? null : (
            <span className="ml-3 text-[9px] font-normal">
              Outstanding: {formatInr(document.outstandingAmount)}
            </span>
          )}
        </p>
        <p>
          <span className="font-semibold">Amount Chargeable (in words): </span>
          {document.amountInWords}
        </p>
        {document.narration ? (
          <p>
            <span className="font-semibold">Note: </span>
            {document.narration}
          </p>
        ) : null}
      </div>

      <div className="grid grid-cols-[1fr_auto] items-end gap-4">
        <div className="flex flex-col gap-1">
          {company.bankName || document.upiUri ? (
            <div className="flex flex-wrap items-start gap-4">
              {company.bankName ? (
                <div>
                  <p className="font-semibold uppercase">
                    Company&apos;s Bank Details
                  </p>
                  <p>
                    Bank: {company.bankName}
                    {company.bankAccountNumber
                      ? ` · A/c No.: ${company.bankAccountNumber}`
                      : ''}
                    {company.bankIfsc ? ` · IFSC: ${company.bankIfsc}` : ''}
                  </p>
                </div>
              ) : null}
              {document.upiUri ? (
                <div className="flex items-center gap-1.5">
                  <UpiQrCode
                    className="size-16 shrink-0"
                    value={document.upiUri}
                  />
                  <div className="flex flex-col gap-0.5">
                    <p className="font-semibold uppercase">
                      Scan to pay with any UPI app
                    </p>
                    <p className="font-semibold tabular-nums">
                      {formatInr(document.outstandingAmount)}
                    </p>
                    {company.upiId ? (
                      <p className="break-all">UPI: {company.upiId}</p>
                    ) : null}
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
          <p className="whitespace-pre-line">{invoiceTermsText(company)}</p>
          {document.exportDeclaration ? (
            <p className="font-semibold">{document.exportDeclaration}</p>
          ) : null}
          {showTax ? (
            <p>Reverse Charge: {document.reverseCharge ? 'Yes' : 'No'}</p>
          ) : null}
        </div>
        <div className="text-right">
          <p className="font-semibold">For {company.legalName}</p>
          <SignatureImage src={company.signatureImage} />
          <div
            className={cn(
              'border-t border-black pt-0.5',
              !company.signatureImage && 'mt-6',
            )}
          >
            {company.authorizedSignatory
              ? `${company.authorizedSignatory} · Authorised Signatory`
              : 'Authorised Signatory'}
          </div>
        </div>
      </div>
    </div>
  )
}
