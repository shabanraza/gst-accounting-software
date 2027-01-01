import { cn } from '#/lib/utils.ts'
import { formatInr } from '#/lib/format-inr.ts'
import {
  formatIndianDate,
  stateLabel,
} from '#/features/documents/gst-invoice-format.ts'
import { UpiQrCode } from '#/features/documents/components/upi-qr-code.tsx'
import {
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

const rule = 'border-t border-dashed border-black'

function Row({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div className={cn('flex justify-between gap-2', strong && 'font-bold')}>
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

export function ThermalVoucher({
  document,
  printId,
  className,
}: VoucherTemplateProps) {
  const { company, party, isInterState, isBillOfSupply } = document
  const showTax = !isBillOfSupply
  const addressLines = companyAddressLines(company)
  const contact = companyContactLine(company)
  const references = referencesLine(document)

  return (
    <div
      className={cn(
        'mx-auto flex w-[72mm] max-w-full flex-col gap-1.5 bg-white p-1 text-[10px] leading-snug text-black print:p-0',
        className,
      )}
      data-invoice-paper=""
      data-template="thermal"
      id={printId}
    >
      <style>
        {'@media print { @page { size: 80mm auto; margin: 4mm; } }'}
      </style>

      <div className="flex flex-col items-center gap-0.5 text-center">
        {company.logoUrl ? (
          <img
            alt=""
            className="size-10 object-contain"
            src={company.logoUrl}
          />
        ) : null}
        <p className="text-xs font-bold uppercase">{company.legalName}</p>
        {company.tradeName && company.tradeName !== company.legalName ? (
          <p>{company.tradeName}</p>
        ) : null}
        {addressLines.length > 0 ? (
          addressLines.map((line) => <p key={line}>{line}</p>)
        ) : (
          <p className="italic">Company address not recorded</p>
        )}
        <p>
          GSTIN/UIN: {company.gstin ?? 'Unregistered'}
          {company.pan ? ` · PAN: ${company.pan}` : ''}
        </p>
        <p>State: {stateLabel(company.stateCode) || company.stateCode}</p>
        {contact ? <p>{contact}</p> : null}
      </div>

      <div className={cn(rule, 'flex flex-col gap-0.5 pt-1.5 text-center')}>
        <p className="text-[11px] font-bold uppercase">{document.title}</p>
        <p>{document.copyLabel}</p>
      </div>

      <div className={cn(rule, 'flex flex-col gap-0.5 pt-1.5')}>
        <Row label={numberLabel(document)} value={document.documentNumber} />
        <Row label="Dated" value={formatIndianDate(document.documentDate)} />
        <Row {...dueDateLine(document)} />
        <Row
          label="Place of Supply"
          value={document.placeOfSupplyLabel || '—'}
        />
        {document.order ? null : (
          <Row label="Payment" value={paymentModeLabel(document)} />
        )}
        {references ? <p>{references}</p> : null}
      </div>

      <div className={cn(rule, 'flex flex-col gap-0.5 pt-1.5')}>
        <p className="font-semibold uppercase">{document.partyLabel}</p>
        <p className="font-semibold">M/s {party.name}</p>
        {party.billingAddress ? (
          <p className="whitespace-pre-line">{party.billingAddress}</p>
        ) : (
          <p className="italic">Address not recorded</p>
        )}
        <p>
          GSTIN/UIN: {party.gstin ?? 'Unregistered'}
          {party.pan ? ` · PAN: ${party.pan}` : ''}
        </p>
        <p>State: {stateLabel(party.stateCode) || party.stateCode}</p>
        {party.contactPhone || party.contactEmail ? (
          <p>
            {[party.contactPhone, party.contactEmail]
              .filter(Boolean)
              .join(' · ')}
          </p>
        ) : null}
        {party.shippingAddress &&
        party.shippingAddress !== party.billingAddress ? (
          <>
            <p className="mt-1 font-semibold uppercase">Shipped to</p>
            <p className="whitespace-pre-line">{party.shippingAddress}</p>
          </>
        ) : null}
      </div>

      <div className={cn(rule, 'flex flex-col gap-1.5 pt-1.5')}>
        {document.lines.map((line) => (
          <div className="flex flex-col" key={line.serial}>
            <p className="font-semibold whitespace-pre-line">
              {line.serial}. {line.description}
            </p>
            <div className="flex justify-between gap-2 tabular-nums">
              <span>
                HSN/SAC {line.hsnCode || '—'} · {line.quantity} {line.unit} x{' '}
                {formatInr(line.rate)}
                {Number(line.discountAmount) > 0
                  ? ` - ${formatInr(line.discountAmount)} disc`
                  : ''}
              </span>
              <span className="font-semibold">{formatInr(line.lineTotal)}</span>
            </div>
            {showTax ? (
              <p className="tabular-nums">
                Taxable {formatInr(line.taxableAmount)}
                {isInterState
                  ? ` · IGST ${line.igstRate}% ${formatInr(line.igstAmount)}`
                  : ` · CGST ${line.cgstRate}% ${formatInr(line.cgstAmount)} · SGST ${line.sgstRate}% ${formatInr(line.sgstAmount)}`}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      <div className={cn(rule, 'flex flex-col gap-0.5 pt-1.5')}>
        <Row
          label={showTax ? 'Taxable Amount' : 'Sub Total'}
          value={formatInr(document.taxableAmount)}
        />
        {!showTax ? null : isInterState ? (
          <Row label="IGST" value={formatInr(document.totalIgst)} />
        ) : (
          <>
            <Row label="CGST" value={formatInr(document.totalCgst)} />
            <Row label="SGST" value={formatInr(document.totalSgst)} />
          </>
        )}
        {Number(document.freight) > 0 ? (
          <Row label="Freight" value={formatInr(document.freight)} />
        ) : null}
        {Number(document.packing) > 0 ? (
          <Row label="Packing" value={formatInr(document.packing)} />
        ) : null}
        {Number(document.billDiscount) > 0 ? (
          <Row
            label="Bill Discount"
            value={`-${formatInr(document.billDiscount)}`}
          />
        ) : null}
        {Number(document.roundOff) !== 0 ? (
          <Row label="Round Off" value={formatInr(document.roundOff)} />
        ) : null}
        {document.withholding ? (
          <Row
            label={document.withholding.label}
            value={`${document.withholding.less ? '-' : ''}${formatInr(document.withholding.amount)}`}
          />
        ) : null}
        <div className="mt-0.5 border-t border-black pt-0.5 text-xs">
          <Row
            label="Grand Total"
            strong
            value={formatInr(document.totalAmount)}
          />
        </div>
        {document.reverseCharge ? (
          <Row
            label="Tax payable on reverse charge"
            value={formatInr(document.totalGstAmount)}
          />
        ) : null}
        {document.order ? null : (
          <Row
            label="Outstanding"
            value={formatInr(document.outstandingAmount)}
          />
        )}
      </div>

      {showTax && document.hsnSummary.length > 0 ? (
        <div className={cn(rule, 'flex flex-col gap-0.5 pt-1.5')}>
          <p className="font-semibold uppercase">HSN/SAC Summary</p>
          {document.hsnSummary.map((row) => (
            <p className="tabular-nums" key={`${row.hsnCode}-${row.gstRate}`}>
              {row.hsnCode} @ {row.gstRate}%: taxable{' '}
              {formatInr(row.taxableAmount)}
              {isInterState
                ? ` · IGST ${formatInr(row.igstAmount)}`
                : ` · CGST ${formatInr(row.cgstAmount)} · SGST ${formatInr(row.sgstAmount)}`}
            </p>
          ))}
        </div>
      ) : null}

      <div className={cn(rule, 'flex flex-col gap-0.5 pt-1.5')}>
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

      {company.bankName || document.upiUri ? (
        <div className={cn(rule, 'flex flex-col items-center gap-1 pt-1.5')}>
          {company.bankName ? (
            <div className="self-start">
              <p className="font-semibold uppercase">
                Company&apos;s Bank Details
              </p>
              <p>Bank: {company.bankName}</p>
              {company.bankAccountNumber ? (
                <p>A/c No.: {company.bankAccountNumber}</p>
              ) : null}
              {company.bankIfsc ? <p>IFSC: {company.bankIfsc}</p> : null}
            </div>
          ) : null}
          {document.upiUri ? (
            <>
              <UpiQrCode className="size-28" value={document.upiUri} />
              <p className="font-semibold uppercase">
                Scan to pay with any UPI app
              </p>
              <p className="font-semibold tabular-nums">
                {formatInr(document.outstandingAmount)}
              </p>
              {company.upiId ? (
                <p className="break-all">UPI: {company.upiId}</p>
              ) : null}
            </>
          ) : null}
        </div>
      ) : null}

      <div className={cn(rule, 'flex flex-col gap-0.5 pt-1.5')}>
        <p className="whitespace-pre-line text-[9px]">
          {invoiceTermsText(company)}
        </p>
        {document.exportDeclaration ? (
          <p className="text-[9px] font-semibold">
            {document.exportDeclaration}
          </p>
        ) : null}
        {showTax ? (
          <p className="text-[9px]">
            Reverse Charge: {document.reverseCharge ? 'Yes' : 'No'}
          </p>
        ) : null}
      </div>

      <div className={cn(rule, 'pt-1.5 text-right')}>
        <p className="font-semibold">For {company.legalName}</p>
        <SignatureImage src={company.signatureImage} />
        <div
          className={cn(
            'border-t border-black pt-0.5',
            !company.signatureImage && 'mt-8',
          )}
        >
          {company.authorizedSignatory
            ? `${company.authorizedSignatory} · Authorised Signatory`
            : 'Authorised Signatory'}
        </div>
      </div>
    </div>
  )
}
