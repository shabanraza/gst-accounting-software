import Decimal from 'decimal.js'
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
  dueDateLine,
  invoiceTermsText,
  numberLabel,
  paymentModeLabel,
  referencesLine,
  SignatureImage,
} from '#/features/documents/components/voucher-template-shared.tsx'

import type { VoucherTemplateProps } from '#/features/documents/components/voucher-template-shared.tsx'

const cell =
  'border border-black p-1 align-top text-[11px] leading-snug text-black'
const headCell =
  'border border-black bg-neutral-100 p-1 text-[10px] font-semibold uppercase leading-snug text-black'
const numCell = cn(cell, 'text-right tabular-nums')

export function ClassicVoucher({
  document,
  printId,
  className,
}: VoucherTemplateProps) {
  const { company, party, isInterState, isBillOfSupply } = document
  // A bill of supply carries no tax, so it drops the taxable and GST columns.
  const showTax = !isBillOfSupply
  const cols = isBillOfSupply ? 9 : isInterState ? 12 : 14
  const metaCols = isBillOfSupply || isInterState ? 2 : 3
  const leftCols = isBillOfSupply ? 5 : isInterState ? 6 : 7
  const addressLines = companyAddressLines(company)
  const shipAddress = party.shippingAddress || party.billingAddress || ''

  return (
    <div
      className={cn(
        'mx-auto min-h-[297mm] w-full max-w-[210mm] bg-white p-[8mm] text-black shadow-(--elevation-1) print:min-h-0 print:p-0 print:shadow-none',
        className,
      )}
      data-invoice-paper=""
      id={printId}
    >
      <table className="w-full border-collapse border border-black text-[11px]">
        <tbody>
          <tr>
            <td className={cell} colSpan={cols}>
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-start gap-2">
                  {company.logoUrl ? (
                    <img
                      alt=""
                      className="size-12 shrink-0 object-contain"
                      src={company.logoUrl}
                    />
                  ) : null}
                  <div className="min-w-0">
                    <p className="text-sm font-bold uppercase">
                      {company.legalName}
                    </p>
                    {company.tradeName &&
                    company.tradeName !== company.legalName ? (
                      <p className="text-[10px]">{company.tradeName}</p>
                    ) : null}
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
                    <p>
                      State:{' '}
                      {stateLabel(company.stateCode) || company.stateCode}
                    </p>
                    {company.contactPhone || company.contactEmail ? (
                      <p>
                        {[company.contactPhone, company.contactEmail]
                          .filter(Boolean)
                          .join(' · ')}
                      </p>
                    ) : null}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <p className="text-base font-bold uppercase tracking-wide">
                    {document.title}
                  </p>
                  <p className="mt-1 text-[10px] font-medium">
                    {document.copyLabel}
                  </p>
                </div>
              </div>
            </td>
          </tr>

          <tr>
            <td className={headCell}>{numberLabel(document)}</td>
            <td className={cell} colSpan={2}>
              {document.documentNumber}
            </td>
            <td className={headCell}>Dated</td>
            <td className={cell} colSpan={metaCols}>
              {formatIndianDate(document.documentDate)}
            </td>
            <td className={headCell}>{dueDateLine(document).label}</td>
            <td className={cell} colSpan={cols - 5 - metaCols}>
              {dueDateLine(document).value}
            </td>
          </tr>

          <tr>
            <td className={headCell}>Place of Supply</td>
            <td className={cell} colSpan={metaCols}>
              {document.placeOfSupplyLabel || '—'}
            </td>
            <td className={headCell}>Mode/Terms of Payment</td>
            <td className={cell} colSpan={cols - 2 - metaCols}>
              {paymentModeLabel(document)}
            </td>
          </tr>

          {(document.poReference ||
            document.challanRef ||
            document.transportMode ||
            document.vehicleNo ||
            document.lrNumber) && (
            <tr>
              <td className={headCell}>References</td>
              <td className={cell} colSpan={cols - 1}>
                {referencesLine(document)}
              </td>
            </tr>
          )}

          <tr>
            <td className={cell} colSpan={Math.floor(cols / 2)}>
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
            </td>
            <td className={cell} colSpan={cols - Math.floor(cols / 2)}>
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
            </td>
          </tr>

          <tr>
            <td className={headCell}>Sr</td>
            <td className={headCell} colSpan={2}>
              Description of Goods
            </td>
            <td className={headCell}>HSN/SAC</td>
            <td className={cn(headCell, 'text-right')}>Qty</td>
            <td className={headCell}>Unit</td>
            <td className={cn(headCell, 'text-right')}>Rate</td>
            <td className={cn(headCell, 'text-right')}>Disc</td>
            {showTax ? (
              <td className={cn(headCell, 'text-right')}>Taxable</td>
            ) : null}
            {!showTax ? null : isInterState ? (
              <>
                <td className={cn(headCell, 'text-right')}>IGST %</td>
                <td className={cn(headCell, 'text-right')}>IGST Amt</td>
              </>
            ) : (
              <>
                <td className={cn(headCell, 'text-right')}>CGST %</td>
                <td className={cn(headCell, 'text-right')}>CGST Amt</td>
                <td className={cn(headCell, 'text-right')}>SGST %</td>
                <td className={cn(headCell, 'text-right')}>SGST Amt</td>
              </>
            )}
            <td className={cn(headCell, 'text-right')}>Amount</td>
          </tr>

          {document.lines.map((line) => (
            <tr key={line.serial}>
              <td className={cn(cell, 'text-center')}>{line.serial}</td>
              <td className={cn(cell, 'whitespace-pre-line')} colSpan={2}>
                {line.description}
              </td>
              <td className={cn(cell, 'font-mono')}>{line.hsnCode || '—'}</td>
              <td className={numCell}>{line.quantity}</td>
              <td className={cell}>{line.unit}</td>
              <td className={numCell}>{formatInr(line.rate)}</td>
              <td className={numCell}>
                {Number(line.discountAmount) > 0
                  ? formatInr(line.discountAmount)
                  : '—'}
              </td>
              {showTax ? (
                <td className={numCell}>{formatInr(line.taxableAmount)}</td>
              ) : null}
              {!showTax ? null : isInterState ? (
                <>
                  <td className={numCell}>{line.igstRate}%</td>
                  <td className={numCell}>{formatInr(line.igstAmount)}</td>
                </>
              ) : (
                <>
                  <td className={numCell}>{line.cgstRate}%</td>
                  <td className={numCell}>{formatInr(line.cgstAmount)}</td>
                  <td className={numCell}>{line.sgstRate}%</td>
                  <td className={numCell}>{formatInr(line.sgstAmount)}</td>
                </>
              )}
              <td className={numCell}>{formatInr(line.lineTotal)}</td>
            </tr>
          ))}

          <tr className="font-semibold">
            <td className={cell} colSpan={8}>
              Total
            </td>
            {showTax ? (
              <td className={numCell}>{formatInr(document.taxableAmount)}</td>
            ) : null}
            {!showTax ? null : isInterState ? (
              <>
                <td className={cell} />
                <td className={numCell}>{formatInr(document.totalIgst)}</td>
              </>
            ) : (
              <>
                <td className={cell} />
                <td className={numCell}>{formatInr(document.totalCgst)}</td>
                <td className={cell} />
                <td className={numCell}>{formatInr(document.totalSgst)}</td>
              </>
            )}
            <td className={numCell}>
              {formatInr(
                document.lines
                  .reduce(
                    (total, line) => total.plus(line.lineTotal),
                    new Decimal(0),
                  )
                  .toFixed(2),
              )}
            </td>
          </tr>

          <tr>
            <td className={cell} colSpan={leftCols}>
              {showTax ? (
                <>
                  <p className="mb-1 text-[10px] font-semibold uppercase">
                    HSN/SAC Summary
                  </p>
                  <table className="w-full border-collapse border border-black text-[10px]">
                    <thead>
                      <tr>
                        <td className={headCell}>HSN/SAC</td>
                        <td className={cn(headCell, 'text-right')}>
                          Taxable Value
                        </td>
                        {isInterState ? (
                          <td className={cn(headCell, 'text-right')}>IGST</td>
                        ) : (
                          <>
                            <td className={cn(headCell, 'text-right')}>CGST</td>
                            <td className={cn(headCell, 'text-right')}>SGST</td>
                          </>
                        )}
                        <td className={cn(headCell, 'text-right')}>
                          Total Tax
                        </td>
                      </tr>
                    </thead>
                    <tbody>
                      {document.hsnSummary.map((row) => (
                        <tr key={row.hsnCode}>
                          <td className={cell}>{row.hsnCode}</td>
                          <td className={numCell}>
                            {formatInr(row.taxableAmount)}
                          </td>
                          {isInterState ? (
                            <td className={numCell}>
                              {formatInr(row.igstAmount)}
                            </td>
                          ) : (
                            <>
                              <td className={numCell}>
                                {formatInr(row.cgstAmount)}
                              </td>
                              <td className={numCell}>
                                {formatInr(row.sgstAmount)}
                              </td>
                            </>
                          )}
                          <td className={numCell}>{formatInr(row.totalTax)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </>
              ) : null}
              <p className={showTax ? 'mt-2' : undefined}>
                <span className="font-semibold">
                  Amount Chargeable (in words):{' '}
                </span>
                {document.amountInWords}
              </p>
              {document.narration ? (
                <p className="mt-1">
                  <span className="font-semibold">Note: </span>
                  {document.narration}
                </p>
              ) : null}
            </td>
            <td className={cell} colSpan={cols - leftCols}>
              <table className="w-full text-[11px]">
                <tbody>
                  <tr>
                    <td className="py-0.5">
                      {showTax ? 'Taxable Amount' : 'Sub Total'}
                    </td>
                    <td className="py-0.5 text-right tabular-nums">
                      {formatInr(document.taxableAmount)}
                    </td>
                  </tr>
                  {!showTax ? null : isInterState ? (
                    <tr>
                      <td className="py-0.5">IGST</td>
                      <td className="py-0.5 text-right tabular-nums">
                        {formatInr(document.totalIgst)}
                      </td>
                    </tr>
                  ) : (
                    <>
                      <tr>
                        <td className="py-0.5">CGST</td>
                        <td className="py-0.5 text-right tabular-nums">
                          {formatInr(document.totalCgst)}
                        </td>
                      </tr>
                      <tr>
                        <td className="py-0.5">SGST</td>
                        <td className="py-0.5 text-right tabular-nums">
                          {formatInr(document.totalSgst)}
                        </td>
                      </tr>
                    </>
                  )}
                  {Number(document.freight) > 0 ? (
                    <tr>
                      <td className="py-0.5">Freight</td>
                      <td className="py-0.5 text-right tabular-nums">
                        {formatInr(document.freight)}
                      </td>
                    </tr>
                  ) : null}
                  {Number(document.packing) > 0 ? (
                    <tr>
                      <td className="py-0.5">Packing</td>
                      <td className="py-0.5 text-right tabular-nums">
                        {formatInr(document.packing)}
                      </td>
                    </tr>
                  ) : null}
                  {Number(document.billDiscount) > 0 ? (
                    <tr>
                      <td className="py-0.5">Bill Discount</td>
                      <td className="py-0.5 text-right tabular-nums">
                        -{formatInr(document.billDiscount)}
                      </td>
                    </tr>
                  ) : null}
                  {Number(document.roundOff) !== 0 ? (
                    <tr>
                      <td className="py-0.5">Round Off</td>
                      <td className="py-0.5 text-right tabular-nums">
                        {formatInr(document.roundOff)}
                      </td>
                    </tr>
                  ) : null}
                  {document.withholding ? (
                    <tr>
                      <td className="py-0.5">{document.withholding.label}</td>
                      <td className="py-0.5 text-right tabular-nums">
                        {document.withholding.less ? '-' : ''}
                        {formatInr(document.withholding.amount)}
                      </td>
                    </tr>
                  ) : null}
                  <tr className="border-t border-black font-bold">
                    <td className="pt-1">Grand Total</td>
                    <td className="pt-1 text-right tabular-nums">
                      {formatInr(document.totalAmount)}
                    </td>
                  </tr>
                  {document.reverseCharge ? (
                    <tr>
                      <td className="py-0.5">Tax payable on reverse charge</td>
                      <td className="py-0.5 text-right tabular-nums">
                        {formatInr(document.totalGstAmount)}
                      </td>
                    </tr>
                  ) : null}
                  {document.order ? null : (
                    <tr>
                      <td className="py-0.5">Outstanding</td>
                      <td className="py-0.5 text-right tabular-nums">
                        {formatInr(document.outstandingAmount)}
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </td>
          </tr>

          <tr>
            <td className={cell} colSpan={leftCols}>
              {company.bankName || document.upiUri ? (
                <div className="flex flex-wrap items-start justify-between gap-3">
                  {company.bankName ? (
                    <div>
                      <p className="text-[10px] font-semibold uppercase">
                        Company&apos;s Bank Details
                      </p>
                      <p>Bank: {company.bankName}</p>
                      {company.bankAccountNumber ? (
                        <p>A/c No.: {company.bankAccountNumber}</p>
                      ) : null}
                      {company.bankIfsc ? (
                        <p>IFSC: {company.bankIfsc}</p>
                      ) : null}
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
              <p className="mt-2 whitespace-pre-line text-[10px]">
                {/* Whether tax is on reverse charge prints on its own line below. */}
                {invoiceTermsText(company)}
              </p>
              {document.exportDeclaration ? (
                <p className="mt-1 text-[10px] font-semibold">
                  {document.exportDeclaration}
                </p>
              ) : null}
              {showTax ? (
                <p className="mt-1 text-[10px]">
                  Reverse Charge: {document.reverseCharge ? 'Yes' : 'No'}
                </p>
              ) : null}
            </td>
            <td
              className={cn(cell, 'align-bottom text-right')}
              colSpan={cols - leftCols}
            >
              <p className="font-semibold">For {company.legalName}</p>
              <SignatureImage src={company.signatureImage} />
              <div
                className={cn(
                  'border-t border-black pt-1',
                  !company.signatureImage && 'mt-10',
                )}
              >
                {company.authorizedSignatory
                  ? `${company.authorizedSignatory} · Authorised Signatory`
                  : 'Authorised Signatory'}
              </div>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  )
}
