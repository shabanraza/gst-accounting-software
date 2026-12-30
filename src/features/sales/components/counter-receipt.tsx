import Decimal from 'decimal.js'
import * as React from 'react'
import { createPortal } from 'react-dom'

import { UpiQrCode } from '#/features/documents/components/upi-qr-code.tsx'
import {
  companyAddressLines,
  companyContactLine,
} from '#/features/documents/components/voucher-template-shared.tsx'
import { formatIndianDate } from '#/features/documents/gst-invoice-format.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

import type { VoucherPrintDocument } from '#/features/documents/voucher-print-types.ts'
import type { CounterSettings } from '#/features/sales/counter-bill.ts'

export type CounterReceiptData = {
  document: VoucherPrintDocument
  /** Null for a walk-in customer, who is not named on the bill. */
  customerName: string | null
  /** Cash handed back. */
  change: string
}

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

const positive = (value: string) => Number(value) > 0

/** A till receipt for an 80 mm or 58 mm roll. */
export function CounterReceipt({
  document,
  customerName,
  change,
  width,
}: CounterReceiptData & { width: CounterSettings['receiptWidth'] }) {
  const { company, party } = document
  const contact = companyContactLine(company)
  const quantity = document.lines
    .reduce((sum, line) => sum.plus(line.quantity), new Decimal(0))
    .toString()
  const cash = document.payments?.find((payment) => payment.label === 'Cash')

  return (
    <div
      className={cn(
        'mx-auto flex max-w-full flex-col gap-1.5 bg-white text-black',
        width === '58'
          ? 'w-[48mm] text-[9px] leading-tight'
          : 'w-[72mm] text-[11px] leading-snug',
      )}
      data-template={`receipt-${width}`}
    >
      <div className="flex flex-col items-center text-center">
        <p className="text-[1.25em] font-bold">
          {company.tradeName || company.legalName}
        </p>
        {companyAddressLines(company).map((line) => (
          <p key={line}>{line}</p>
        ))}
        {contact ? <p>{contact}</p> : null}
        {company.gstin ? <p>GSTIN: {company.gstin}</p> : null}
      </div>

      <div className={cn(rule, 'pt-1.5')}>
        <p className="text-center font-bold">{document.title}</p>
        <Row label="Bill no." value={document.documentNumber} />
        <Row label="Date" value={formatIndianDate(document.documentDate)} />
        {customerName ? (
          <>
            <Row label="Customer" value={customerName} />
            {party.contactPhone ? (
              <Row label="Phone" value={party.contactPhone} />
            ) : null}
            {party.gstin ? <Row label="GSTIN" value={party.gstin} /> : null}
            {party.billingAddress ? (
              <p className="whitespace-pre-line">{party.billingAddress}</p>
            ) : null}
          </>
        ) : null}
        {document.isInterState ? (
          <Row label="Place of supply" value={document.placeOfSupplyLabel} />
        ) : null}
      </div>

      <div className={cn(rule, 'flex flex-col gap-1 pt-1.5')}>
        {document.lines.map((line) => (
          <div key={line.serial}>
            <p className="font-semibold break-words">
              {line.serial}. {line.description}
            </p>
            <div className="flex justify-between gap-2 tabular-nums">
              <span>
                {Number(line.quantity)} {line.unit} × {formatInr(line.rate)}
                {positive(line.discountAmount)
                  ? ` − ${formatInr(line.discountAmount)}`
                  : ''}
              </span>
              <span>{formatInr(line.lineTotal)}</span>
            </div>
            {line.hsnCode || !document.isBillOfSupply ? (
              <p>
                {line.hsnCode ? `HSN ${line.hsnCode}` : ''}
                {document.isBillOfSupply
                  ? ''
                  : `${line.hsnCode ? ' · ' : ''}GST ${Number(line.gstRate)}%`}
              </p>
            ) : null}
          </div>
        ))}
      </div>

      <div className={cn(rule, 'pt-1.5')}>
        <Row
          label={`Items ${document.lines.length}, quantity ${quantity}`}
          value=""
        />
        {document.isBillOfSupply ? null : (
          <>
            <Row
              label="Taxable amount"
              value={formatInr(document.taxableAmount)}
            />
            {document.isInterState ? (
              <Row label="IGST" value={formatInr(document.totalIgst)} />
            ) : (
              <>
                <Row label="CGST" value={formatInr(document.totalCgst)} />
                <Row label="SGST" value={formatInr(document.totalSgst)} />
              </>
            )}
          </>
        )}
        {positive(document.billDiscount) ? (
          <Row
            label="Bill discount"
            value={`− ${formatInr(document.billDiscount)}`}
          />
        ) : null}
        {Number(document.roundOff) !== 0 ? (
          <Row label="Round off" value={formatInr(document.roundOff)} />
        ) : null}
        <div className="mt-1 border-t border-black pt-1 text-[1.2em]">
          <Row label="Total" strong value={formatInr(document.totalAmount)} />
        </div>
      </div>

      <div className={cn(rule, 'pt-1.5')}>
        {document.payments?.map((payment, index) => (
          <Row
            key={`${payment.label}-${index}`}
            label={payment.label}
            value={formatInr(
              payment === cash
                ? new Decimal(payment.amount).plus(change).toFixed(2)
                : payment.amount,
            )}
          />
        ))}
        {positive(change) ? (
          <Row label="Change returned" value={formatInr(change)} />
        ) : null}
        {positive(document.outstandingAmount) ? (
          <Row
            label="Balance due"
            strong
            value={formatInr(document.outstandingAmount)}
          />
        ) : null}
      </div>

      {document.upiUri ? (
        <div className={cn(rule, 'flex flex-col items-center gap-1 pt-1.5')}>
          <UpiQrCode className="size-28" value={document.upiUri} />
          <p>Scan to pay the balance</p>
        </div>
      ) : null}

      <div className={cn(rule, 'pt-1.5 text-center')}>
        {company.invoiceTerms?.trim() ? (
          <p className="text-left whitespace-pre-line">
            {company.invoiceTerms.trim()}
          </p>
        ) : null}
        <p>Thank you, visit again</p>
      </div>
    </div>
  )
}

const MARGIN_MM = 3
const pxToMm = (px: number) => (px / 96) * 25.4

/**
 * The receipt outside the app, seen only on paper. The page is cut to the
 * receipt's own length, so the roll stops where the receipt ends.
 */
export function PrintedReceipt({
  width,
  onReady,
  ...receipt
}: CounterReceiptData & {
  width: CounterSettings['receiptWidth']
  /** The receipt is laid out and can be printed. */
  onReady: () => void
}) {
  const ref = React.useRef<HTMLDivElement>(null)
  const [length, setLength] = React.useState<number | null>(null)
  React.useLayoutEffect(() => {
    const height = ref.current?.getBoundingClientRect().height ?? 0
    setLength(Math.ceil(pxToMm(height)) + MARGIN_MM * 2 + 2)
  }, [])
  const ready = React.useEffectEvent(onReady)
  React.useEffect(() => {
    if (length === null) return
    const frame = requestAnimationFrame(() => ready())
    return () => cancelAnimationFrame(frame)
  }, [length])

  return createPortal(
    <div
      aria-hidden
      className="absolute top-0 -left-[200mm] print:static"
      data-receipt-root=""
      ref={ref}
    >
      <style>
        {`@media print {
          @page { size: ${width}mm ${length ?? 200}mm; margin: ${MARGIN_MM}mm; }
          body > *:not([data-receipt-root]) { display: none !important; }
          html, body { background: white !important; min-height: 0 !important; height: auto !important; }
        }`}
      </style>
      <CounterReceipt {...receipt} width={width} />
    </div>,
    window.document.body,
  )
}
