import Decimal from 'decimal.js'

import { cn } from '#/lib/utils.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { formatTotalQuantity } from '#/features/accounting/voucher-math.ts'
import {
  formatIndianDate,
  stateLabel,
} from '#/features/documents/gst-invoice-format.ts'
import { UpiQrCode } from '#/features/documents/components/upi-qr-code.tsx'
import {
  companyAddressLines,
  dueDateLine,
  invoiceTermsText,
  numberLabel,
  paymentModeLabel,
  referencesLine,
  SignatureImage,
} from '#/features/documents/components/voucher-template-shared.tsx'

import type { VoucherTemplateProps } from '#/features/documents/components/voucher-template-shared.tsx'

const cell = 'border border-neutral-500 px-1.5 py-1 align-top'
const headCell = cn(cell, 'bg-neutral-100 text-left font-semibold')
const numCell = cn(cell, 'text-right tabular-nums whitespace-nowrap')
const numHead = cn(headCell, 'text-right')
/** The title bar of a boxed section, such as "Bill To". */
const bar =
  'border-b border-neutral-500 bg-neutral-100 px-1.5 py-0.5 font-semibold'
const half = 'grid grid-cols-2 divide-x divide-neutral-500'

const sum = (values: Array<string>) =>
  values.reduce((total, value) => total.plus(value || '0'), new Decimal(0))

/** "₹10.00 (1%)": a line's discount with the share of the price it took. */
function discountText(line: {
  quantity: string
  rate: string
  discountAmount: string
}) {
  const gross = new Decimal(line.quantity || '0').mul(line.rate || '0')
  if (Number(line.discountAmount) <= 0 || gross.lte(0)) return '—'
  const percent = new Decimal(line.discountAmount)
    .div(gross)
    .mul(100)
    .toDecimalPlaces(2)
  return `${formatInr(line.discountAmount)} (${percent.toString()}%)`
}

function Amount({
  label,
  value,
  strong,
}: {
  label: string
  value: string
  strong?: boolean
}) {
  return (
    <div
      className={cn(
        'flex justify-between gap-3 px-1.5 py-0.5',
        strong && 'border-y border-neutral-500 bg-neutral-100 font-bold',
      )}
    >
      <span>{label}</span>
      <span className="tabular-nums">{value}</span>
    </div>
  )
}

/** The standard layout: parties and invoice details, items, then totals. */
export function ClassicVoucher({
  document,
  printId,
  className,
}: VoucherTemplateProps) {
  const { company, party, isInterState, isBillOfSupply, lines } = document
  // A bill of supply carries no tax, so it drops the GST column and summary.
  const showTax = !isBillOfSupply
  const addressLines = companyAddressLines(company)
  const due = dueDateLine(document)
  const references = referencesLine(document)
  const shipTo =
    party.shippingAddress && party.shippingAddress !== party.billingAddress
      ? party.shippingAddress
      : ''
  const subTotal = sum(lines.map((line) => line.lineTotal))
  const saved = sum(lines.map((line) => line.discountAmount)).plus(
    document.billDiscount || '0',
  )
  // Returns reduce what is due too, so this is not only money received.
  const settled = new Decimal(document.totalAmount || '0').minus(
    document.outstandingAmount || '0',
  )
  const isSale = document.kind === 'sales'
  // Quotations, orders and purchase bills are not invoices of ours.
  const isInvoice = !document.order && document.title.includes('Invoice')
  const columnTotal = formatTotalQuantity(
    lines.map((line) => ({
      itemId: 'line',
      unit: line.unit,
      quantity: line.quantity,
    })),
  )

  return (
    <div
      className={cn(
        'mx-auto min-h-[297mm] w-full max-w-[210mm] bg-white p-[8mm] text-[11px] leading-snug text-black shadow-(--elevation-1) print:min-h-0 print:p-0 print:shadow-none',
        className,
      )}
      data-invoice-paper=""
      id={printId}
    >
      <div className="relative pb-1.5 text-center">
        <p className="text-lg font-bold">{document.title}</p>
        <p className="absolute right-0 bottom-1.5 text-[10px]">
          {document.cancelled ? (
            <span className="mr-2 font-bold uppercase">Cancelled</span>
          ) : null}
          {document.copyLabel}
        </p>
      </div>
      <div className="divide-y divide-neutral-500 border border-neutral-500">
        <div className="flex items-start gap-3 p-2">
          {company.logoUrl ? (
            <img
              alt=""
              className="size-16 shrink-0 object-contain"
              src={company.logoUrl}
            />
          ) : null}
          <div className="min-w-0">
            <p className="text-xl font-bold">{company.legalName}</p>
            {company.tradeName && company.tradeName !== company.legalName ? (
              <p>{company.tradeName}</p>
            ) : null}
            {addressLines.length > 0 ? (
              <p>{addressLines.join(', ')}</p>
            ) : (
              <p className="text-neutral-600 italic">
                Company address not recorded
              </p>
            )}
            {company.contactPhone || company.contactEmail ? (
              <p>
                {[
                  company.contactPhone && `Phone: ${company.contactPhone}`,
                  company.contactEmail && `Email: ${company.contactEmail}`,
                ]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
            ) : null}
            <p>
              GSTIN: {company.gstin ?? 'Unregistered'}
              {company.pan ? ` · PAN: ${company.pan}` : ''}
              {' · '}State: {stateLabel(company.stateCode) || company.stateCode}
            </p>
          </div>
        </div>

        <div className={half}>
          <div>
            <p className={bar}>{document.partyLabel}</p>
            <div className="px-1.5 py-1">
              <p className="font-semibold">{party.name}</p>
              {party.billingAddress ? (
                <p className="whitespace-pre-line">{party.billingAddress}</p>
              ) : (
                <p className="text-neutral-600 italic">Address not recorded</p>
              )}
              {party.contactPhone ? (
                <p>Contact No.: {party.contactPhone}</p>
              ) : null}
              {party.contactEmail ? <p>Email: {party.contactEmail}</p> : null}
              <p>
                GSTIN: {party.gstin ?? 'Unregistered'}
                {party.pan ? ` · PAN: ${party.pan}` : ''}
              </p>
              <p>State: {stateLabel(party.stateCode) || party.stateCode}</p>
            </div>
          </div>
          <div>
            <p className={bar}>{isInvoice ? 'Invoice Details' : 'Details'}</p>
            <div className="px-1.5 py-1">
              <p>
                {numberLabel(document)}: {document.documentNumber}
              </p>
              <p>Date: {formatIndianDate(document.documentDate)}</p>
              <p>
                {due.label}: {due.value}
              </p>
              <p>Place of Supply: {document.placeOfSupplyLabel || '—'}</p>
              <p>Payment: {paymentModeLabel(document)}</p>
              {references ? <p>{references}</p> : null}
              {showTax ? (
                <p>Reverse Charge: {document.reverseCharge ? 'Yes' : 'No'}</p>
              ) : null}
            </div>
          </div>
        </div>

        {shipTo ? (
          <div>
            <p className={bar}>Ship To</p>
            <div className="px-1.5 py-1">
              <p className="font-semibold">{party.name}</p>
              <p className="whitespace-pre-line">{shipTo}</p>
              <p>State: {stateLabel(party.stateCode) || party.stateCode}</p>
            </div>
          </div>
        ) : null}

        {/* The 1px pull lets the cell borders sit on the box's own. */}
        <div>
          <table className="-mx-px w-[calc(100%+2px)] border-collapse">
            <thead>
              <tr>
                <th className={headCell}>#</th>
                <th className={headCell}>Item name</th>
                <th className={headCell}>HSN/SAC</th>
                <th className={numHead}>Quantity</th>
                <th className={numHead}>Price/Unit</th>
                <th className={numHead}>Discount</th>
                {showTax ? <th className={numHead}>Taxable value</th> : null}
                {showTax ? <th className={numHead}>GST</th> : null}
                <th className={numHead}>Amount</th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line) => (
                <tr key={line.serial}>
                  <td className={cell}>{line.serial}</td>
                  <td className={cn(cell, 'whitespace-pre-line')}>
                    {line.description}
                  </td>
                  <td className={cell}>{line.hsnCode || '—'}</td>
                  <td className={numCell}>
                    {line.quantity} {line.unit}
                  </td>
                  <td className={numCell}>{formatInr(line.rate)}</td>
                  <td className={numCell}>{discountText(line)}</td>
                  {showTax ? (
                    <td className={numCell}>{formatInr(line.taxableAmount)}</td>
                  ) : null}
                  {showTax ? (
                    <td className={numCell}>
                      {formatInr(line.gstAmount)} ({Number(line.gstRate)}%)
                    </td>
                  ) : null}
                  <td className={numCell}>{formatInr(line.lineTotal)}</td>
                </tr>
              ))}
              <tr className="font-semibold">
                <td className={cell} />
                <td className={cell}>Total</td>
                <td className={cell} />
                <td className={numCell}>{columnTotal}</td>
                <td className={cell} />
                <td className={numCell}>
                  {formatInr(
                    sum(lines.map((line) => line.discountAmount)).toFixed(2),
                  )}
                </td>
                {showTax ? (
                  <td className={numCell}>
                    {formatInr(document.taxableAmount)}
                  </td>
                ) : null}
                {showTax ? (
                  <td className={numCell}>
                    {formatInr(document.totalGstAmount)}
                  </td>
                ) : null}
                <td className={numCell}>{formatInr(subTotal.toFixed(2))}</td>
              </tr>
            </tbody>
          </table>
        </div>

        <div className="grid grid-cols-[3fr_2fr] divide-x divide-neutral-500">
          <div>
            {showTax ? (
              <>
                <p className={bar}>Tax Summary</p>
                <table className="-mx-px w-[calc(100%+2px)] border-collapse text-[10px]">
                  <thead>
                    <tr>
                      <th className={headCell}>HSN/SAC</th>
                      <th className={numHead}>Taxable amount</th>
                      {isInterState ? (
                        <th className={numHead}>IGST</th>
                      ) : (
                        <>
                          <th className={numHead}>CGST</th>
                          <th className={numHead}>SGST</th>
                        </>
                      )}
                      <th className={numHead}>Total tax</th>
                    </tr>
                  </thead>
                  <tbody>
                    {document.hsnSummary.map((row) => {
                      const tax = (amount: string, rate: number) =>
                        `${formatInr(amount)} (${rate}%)`
                      const rate = Number(row.gstRate)
                      return (
                        <tr key={`${row.hsnCode}-${row.gstRate}`}>
                          <td className={cell}>{row.hsnCode}</td>
                          <td className={numCell}>
                            {formatInr(row.taxableAmount)}
                          </td>
                          {isInterState ? (
                            <td className={numCell}>
                              {tax(row.igstAmount, rate)}
                            </td>
                          ) : (
                            <>
                              <td className={numCell}>
                                {tax(row.cgstAmount, rate / 2)}
                              </td>
                              <td className={numCell}>
                                {tax(row.sgstAmount, rate / 2)}
                              </td>
                            </>
                          )}
                          <td className={numCell}>{formatInr(row.totalTax)}</td>
                        </tr>
                      )
                    })}
                    <tr className="font-semibold">
                      <td className={cell}>Total</td>
                      <td className={numCell}>
                        {formatInr(document.taxableAmount)}
                      </td>
                      {isInterState ? (
                        <td className={numCell}>
                          {formatInr(document.totalIgst)}
                        </td>
                      ) : (
                        <>
                          <td className={numCell}>
                            {formatInr(document.totalCgst)}
                          </td>
                          <td className={numCell}>
                            {formatInr(document.totalSgst)}
                          </td>
                        </>
                      )}
                      <td className={numCell}>
                        {formatInr(document.totalGstAmount)}
                      </td>
                    </tr>
                  </tbody>
                </table>
              </>
            ) : null}
          </div>
          <div>
            <Amount label="Sub Total" value={formatInr(subTotal.toFixed(2))} />
            {Number(document.billDiscount) > 0 ? (
              <Amount
                label="Bill Discount"
                value={`-${formatInr(document.billDiscount)}`}
              />
            ) : null}
            {Number(document.freight) > 0 ? (
              <Amount label="Freight" value={formatInr(document.freight)} />
            ) : null}
            {Number(document.packing) > 0 ? (
              <Amount label="Packing" value={formatInr(document.packing)} />
            ) : null}
            {Number(document.roundOff) !== 0 ? (
              <Amount label="Round Off" value={formatInr(document.roundOff)} />
            ) : null}
            {document.withholding ? (
              <Amount
                label={document.withholding.label}
                value={`${document.withholding.less ? '-' : ''}${formatInr(document.withholding.amount)}`}
              />
            ) : null}
            <Amount
              label="Total"
              strong
              value={formatInr(document.totalAmount)}
            />
            <div className="border-b border-neutral-500 px-1.5 py-1">
              <p className="font-semibold">
                {isInvoice ? 'Invoice Amount In Words:' : 'Amount In Words:'}
              </p>
              <p>{document.amountInWords}</p>
            </div>
            {document.reverseCharge ? (
              <Amount
                label="Tax payable on reverse charge"
                value={formatInr(document.totalGstAmount)}
              />
            ) : null}
            {document.order || document.cancelled ? null : (
              <>
                {settled.gt(0) ? (
                  <Amount
                    label={isSale ? 'Received / adjusted' : 'Paid / adjusted'}
                    value={formatInr(settled.toFixed(2))}
                  />
                ) : null}
                <Amount
                  label="Balance"
                  value={formatInr(document.outstandingAmount)}
                />
              </>
            )}
            {isSale && saved.gt(0) ? (
              <Amount label="You Saved" value={formatInr(saved.toFixed(2))} />
            ) : null}
          </div>
        </div>

        <div className={half}>
          <div>
            <p className={bar}>Description</p>
            <p className="px-1.5 py-1 whitespace-pre-line">
              {document.narration || '—'}
            </p>
          </div>
          <div>
            <p className={bar}>Terms and Conditions</p>
            <div className="px-1.5 py-1">
              <p className="whitespace-pre-line">{invoiceTermsText(company)}</p>
              {document.exportDeclaration ? (
                <p className="mt-1 font-semibold">
                  {document.exportDeclaration}
                </p>
              ) : null}
            </div>
          </div>
        </div>

        <div className={cn(half, 'break-inside-avoid')}>
          <div>
            {company.bankName || document.upiUri ? (
              <p className={bar}>Bank Details</p>
            ) : null}
            <div className="flex items-start gap-2 px-1.5 py-1">
              {document.upiUri ? (
                <div className="flex shrink-0 flex-col items-center gap-0.5">
                  <UpiQrCode className="size-24" value={document.upiUri} />
                  <p className="text-[9px] font-semibold">Scan to pay (UPI)</p>
                </div>
              ) : null}
              <div className="min-w-0">
                {company.bankName ? <p>Bank Name: {company.bankName}</p> : null}
                {company.bankAccountNumber ? (
                  <p>Account No.: {company.bankAccountNumber}</p>
                ) : null}
                {company.bankIfsc ? <p>IFSC: {company.bankIfsc}</p> : null}
                {company.upiId ? (
                  <p className="break-all">UPI: {company.upiId}</p>
                ) : null}
              </div>
            </div>
          </div>
          <div className="flex flex-col">
            <p className={bar}>For {company.legalName}</p>
            <div className="mt-auto px-1.5 py-1 text-center">
              <SignatureImage src={company.signatureImage} />
              <p className={cn(!company.signatureImage && 'mt-10')}>
                {company.authorizedSignatory
                  ? `${company.authorizedSignatory} · Authorised Signatory`
                  : 'Authorised Signatory'}
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
