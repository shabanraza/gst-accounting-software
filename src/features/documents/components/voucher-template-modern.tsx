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

const th = 'px-2 py-1.5 text-[10px] font-semibold uppercase tracking-wide'
const td = 'px-2 py-1.5 align-top text-[11px] leading-snug'
const num = 'text-right tabular-nums'

function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5">
      <p className="text-[9px] font-semibold uppercase tracking-wide text-neutral-600">
        {label}
      </p>
      <p className="text-[11px] font-medium">{value}</p>
    </div>
  )
}

export function ModernVoucher({
  document,
  printId,
  className,
}: VoucherTemplateProps) {
  const { company, party, isInterState, isBillOfSupply } = document
  const showTax = !isBillOfSupply
  const addressLines = companyAddressLines(company)
  const contact = companyContactLine(company)
  const shipAddress = party.shippingAddress || party.billingAddress || ''
  const references = referencesLine(document)

  return (
    <div
      className={cn(
        'mx-auto min-h-[297mm] w-full max-w-[210mm] bg-white p-[8mm] text-[11px] text-black shadow-(--elevation-1) print:min-h-0 print:p-0 print:shadow-none',
        className,
      )}
      data-invoice-paper=""
      data-template="modern"
      id={printId}
    >
      <div className="flex items-start justify-between gap-4 bg-neutral-900 px-5 py-4 text-white [print-color-adjust:exact] print:[-webkit-print-color-adjust:exact]">
        <div className="flex min-w-0 items-start gap-3">
          {company.logoUrl ? (
            <img
              alt=""
              className="size-12 shrink-0 rounded-sm bg-white object-contain p-0.5"
              src={company.logoUrl}
            />
          ) : null}
          <div className="min-w-0">
            <p className="text-base font-bold uppercase tracking-wide">
              {company.legalName}
            </p>
            {company.tradeName && company.tradeName !== company.legalName ? (
              <p className="text-[10px] text-neutral-300">
                {company.tradeName}
              </p>
            ) : null}
          </div>
        </div>
        <div className="shrink-0 text-right">
          <p className="text-lg font-bold uppercase tracking-widest">
            {document.title}
          </p>
          <p className="text-[10px] text-neutral-300">{document.copyLabel}</p>
        </div>
      </div>

      <div className="flex flex-col gap-5 px-5 py-5">
        <div className="grid grid-cols-2 gap-6">
          <div className="flex flex-col gap-0.5 leading-snug">
            {addressLines.length > 0 ? (
              addressLines.map((line) => <p key={line}>{line}</p>)
            ) : (
              <p className="italic text-neutral-600">
                Company address not recorded
              </p>
            )}
            <p>
              GSTIN/UIN: {company.gstin ?? 'Unregistered'}
              {company.pan ? ` · PAN: ${company.pan}` : ''}
            </p>
            <p>State: {stateLabel(company.stateCode) || company.stateCode}</p>
            {contact ? <p>{contact}</p> : null}
          </div>
          <div className="grid grid-cols-2 gap-x-4 gap-y-3">
            <Meta
              label={numberLabel(document)}
              value={document.documentNumber}
            />
            <Meta
              label="Dated"
              value={formatIndianDate(document.documentDate)}
            />
            <Meta {...dueDateLine(document)} />
            {document.order ? null : (
              <Meta label="Payment" value={paymentModeLabel(document)} />
            )}
            <Meta
              label="Place of Supply"
              value={document.placeOfSupplyLabel || '—'}
            />
            {references ? <Meta label="References" value={references} /> : null}
          </div>
        </div>

        <div className="grid grid-cols-2 gap-6 border-y border-neutral-300 py-4">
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
        </div>

        <table className="w-full border-collapse">
          <thead>
            <tr className="bg-neutral-100 text-left [print-color-adjust:exact] print:[-webkit-print-color-adjust:exact]">
              <th className={th}>Sr</th>
              <th className={th}>Description of Goods</th>
              <th className={th}>HSN/SAC</th>
              <th className={cn(th, num)}>Qty</th>
              <th className={th}>Unit</th>
              <th className={cn(th, num)}>Rate</th>
              <th className={cn(th, num)}>Disc</th>
              {showTax ? <th className={cn(th, num)}>Taxable</th> : null}
              {!showTax ? null : isInterState ? (
                <>
                  <th className={cn(th, num)}>IGST %</th>
                  <th className={cn(th, num)}>IGST Amt</th>
                </>
              ) : (
                <>
                  <th className={cn(th, num)}>CGST %</th>
                  <th className={cn(th, num)}>CGST Amt</th>
                  <th className={cn(th, num)}>SGST %</th>
                  <th className={cn(th, num)}>SGST Amt</th>
                </>
              )}
              <th className={cn(th, num)}>Amount</th>
            </tr>
          </thead>
          <tbody>
            {document.lines.map((line) => (
              <tr className="border-b border-neutral-200" key={line.serial}>
                <td className={td}>{line.serial}</td>
                <td className={cn(td, 'whitespace-pre-line')}>
                  {line.description}
                </td>
                <td className={cn(td, 'font-mono')}>{line.hsnCode || '—'}</td>
                <td className={cn(td, num)}>{line.quantity}</td>
                <td className={td}>{line.unit}</td>
                <td className={cn(td, num)}>{formatInr(line.rate)}</td>
                <td className={cn(td, num)}>
                  {Number(line.discountAmount) > 0
                    ? formatInr(line.discountAmount)
                    : '—'}
                </td>
                {showTax ? (
                  <td className={cn(td, num)}>
                    {formatInr(line.taxableAmount)}
                  </td>
                ) : null}
                {!showTax ? null : isInterState ? (
                  <>
                    <td className={cn(td, num)}>{line.igstRate}%</td>
                    <td className={cn(td, num)}>
                      {formatInr(line.igstAmount)}
                    </td>
                  </>
                ) : (
                  <>
                    <td className={cn(td, num)}>{line.cgstRate}%</td>
                    <td className={cn(td, num)}>
                      {formatInr(line.cgstAmount)}
                    </td>
                    <td className={cn(td, num)}>{line.sgstRate}%</td>
                    <td className={cn(td, num)}>
                      {formatInr(line.sgstAmount)}
                    </td>
                  </>
                )}
                <td className={cn(td, num, 'font-semibold')}>
                  {formatInr(line.lineTotal)}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="grid grid-cols-[1fr_auto] items-start gap-8">
          <div className="flex min-w-0 flex-col gap-3">
            {showTax ? (
              <div className="flex flex-col gap-1">
                <p className="text-[10px] font-semibold uppercase tracking-wide">
                  HSN/SAC Summary
                </p>
                <table className="w-full border-collapse text-[10px]">
                  <thead>
                    <tr className="border-b border-neutral-300 text-left">
                      <th className="py-1 pr-2 font-semibold uppercase">
                        HSN/SAC
                      </th>
                      <th className={cn(th, num, 'px-1 py-1')}>
                        Taxable Value
                      </th>
                      {isInterState ? (
                        <th className={cn(th, num, 'px-1 py-1')}>IGST</th>
                      ) : (
                        <>
                          <th className={cn(th, num, 'px-1 py-1')}>CGST</th>
                          <th className={cn(th, num, 'px-1 py-1')}>SGST</th>
                        </>
                      )}
                      <th className={cn(th, num, 'px-1 py-1')}>Total Tax</th>
                    </tr>
                  </thead>
                  <tbody>
                    {document.hsnSummary.map((row) => (
                      <tr
                        className="border-b border-neutral-200"
                        key={`${row.hsnCode}-${row.gstRate}`}
                      >
                        <td className="py-1 pr-2">
                          {row.hsnCode} @ {row.gstRate}%
                        </td>
                        <td className={cn('px-1 py-1', num)}>
                          {formatInr(row.taxableAmount)}
                        </td>
                        {isInterState ? (
                          <td className={cn('px-1 py-1', num)}>
                            {formatInr(row.igstAmount)}
                          </td>
                        ) : (
                          <>
                            <td className={cn('px-1 py-1', num)}>
                              {formatInr(row.cgstAmount)}
                            </td>
                            <td className={cn('px-1 py-1', num)}>
                              {formatInr(row.sgstAmount)}
                            </td>
                          </>
                        )}
                        <td className={cn('px-1 py-1', num)}>
                          {formatInr(row.totalTax)}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            ) : null}
            <p>
              <span className="font-semibold">
                Amount Chargeable (in words):{' '}
              </span>
              {document.amountInWords}
            </p>
            {document.narration ? (
              <p>
                <span className="font-semibold">Note: </span>
                {document.narration}
              </p>
            ) : null}
          </div>

          <table className="min-w-56 text-[11px]">
            <tbody>
              <tr>
                <td className="py-0.5 pr-6">
                  {showTax ? 'Taxable Amount' : 'Sub Total'}
                </td>
                <td className={cn('py-0.5', num)}>
                  {formatInr(document.taxableAmount)}
                </td>
              </tr>
              {!showTax ? null : isInterState ? (
                <tr>
                  <td className="py-0.5 pr-6">IGST</td>
                  <td className={cn('py-0.5', num)}>
                    {formatInr(document.totalIgst)}
                  </td>
                </tr>
              ) : (
                <>
                  <tr>
                    <td className="py-0.5 pr-6">CGST</td>
                    <td className={cn('py-0.5', num)}>
                      {formatInr(document.totalCgst)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-0.5 pr-6">SGST</td>
                    <td className={cn('py-0.5', num)}>
                      {formatInr(document.totalSgst)}
                    </td>
                  </tr>
                </>
              )}
              {Number(document.freight) > 0 ? (
                <tr>
                  <td className="py-0.5 pr-6">Freight</td>
                  <td className={cn('py-0.5', num)}>
                    {formatInr(document.freight)}
                  </td>
                </tr>
              ) : null}
              {Number(document.packing) > 0 ? (
                <tr>
                  <td className="py-0.5 pr-6">Packing</td>
                  <td className={cn('py-0.5', num)}>
                    {formatInr(document.packing)}
                  </td>
                </tr>
              ) : null}
              {Number(document.billDiscount) > 0 ? (
                <tr>
                  <td className="py-0.5 pr-6">Bill Discount</td>
                  <td className={cn('py-0.5', num)}>
                    -{formatInr(document.billDiscount)}
                  </td>
                </tr>
              ) : null}
              {Number(document.roundOff) !== 0 ? (
                <tr>
                  <td className="py-0.5 pr-6">Round Off</td>
                  <td className={cn('py-0.5', num)}>
                    {formatInr(document.roundOff)}
                  </td>
                </tr>
              ) : null}
              {document.withholding ? (
                <tr>
                  <td className="py-0.5 pr-6">{document.withholding.label}</td>
                  <td className={cn('py-0.5', num)}>
                    {document.withholding.less ? '-' : ''}
                    {formatInr(document.withholding.amount)}
                  </td>
                </tr>
              ) : null}
              <tr className="border-t-2 border-neutral-900 text-sm font-bold">
                <td className="pt-1.5 pr-6">Grand Total</td>
                <td className={cn('pt-1.5', num)}>
                  {formatInr(document.totalAmount)}
                </td>
              </tr>
              {document.reverseCharge ? (
                <tr>
                  <td className="py-0.5 pr-6">Tax payable on reverse charge</td>
                  <td className={cn('py-0.5', num)}>
                    {formatInr(document.totalGstAmount)}
                  </td>
                </tr>
              ) : null}
              {document.order ? null : (
                <tr>
                  <td className="py-0.5 pr-6">Outstanding</td>
                  <td className={cn('py-0.5', num)}>
                    {formatInr(document.outstandingAmount)}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-[1fr_auto] items-end gap-8 border-t border-neutral-300 pt-4">
          <div className="flex flex-col gap-2">
            {company.bankName || document.upiUri ? (
              <div className="flex flex-wrap items-start gap-6">
                {company.bankName ? (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wide">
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
                  <div className="flex items-center gap-2">
                    <UpiQrCode
                      className="size-24 shrink-0"
                      value={document.upiUri}
                    />
                    <div className="flex flex-col gap-0.5">
                      <p className="text-[10px] font-semibold uppercase">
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
            <p className="whitespace-pre-line text-[10px]">
              {invoiceTermsText(company)}
            </p>
            {document.exportDeclaration ? (
              <p className="text-[10px] font-semibold">
                {document.exportDeclaration}
              </p>
            ) : null}
            {showTax ? (
              <p className="text-[10px]">
                Reverse Charge: {document.reverseCharge ? 'Yes' : 'No'}
              </p>
            ) : null}
          </div>
          <div className="text-right">
            <p className="font-semibold">For {company.legalName}</p>
            <SignatureImage src={company.signatureImage} />
            <div
              className={cn(
                'border-t border-neutral-900 pt-1',
                !company.signatureImage && 'mt-10',
              )}
            >
              {company.authorizedSignatory
                ? `${company.authorizedSignatory} · Authorised Signatory`
                : 'Authorised Signatory'}
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
