import { LineBatch } from '#/features/accounting/components/line-batch.tsx'
import type { BatchOption } from '#/features/accounting/components/line-batch.tsx'
import * as React from 'react'
import Decimal from 'decimal.js'

import { FieldError } from '#/components/form-field.tsx'
import { Button } from '#/components/ui/button.tsx'
import { Input } from '#/components/ui/input.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { ItemPricesPopover } from '#/features/accounting/components/item-prices-popover.tsx'
import {
  VoucherColumnHead,
  useVoucherColumnWidths,
} from '#/features/accounting/components/voucher-column-head.tsx'
import {
  ColumnChooser,
  useHiddenColumns,
} from '#/features/accounting/components/column-chooser.tsx'
import { LineMenu } from '#/features/accounting/components/line-menu.tsx'
import { LineGstRate } from '#/features/accounting/components/line-gst-rate.tsx'
import { rateFromPrice } from '#/features/accounting/item-price-history.ts'
import type {
  LineStock,
  VoucherLineProblems,
} from '#/features/accounting/voucher-check.ts'
import {
  INDEX_WIDTH,
  gridMinWidth,
} from '#/features/accounting/voucher-columns.ts'
import type { VoucherColumn } from '#/features/accounting/voucher-columns.ts'
import type {
  ComputedVoucherLine,
  SupplyRegion,
  TaxMode,
  VoucherLineDraft,
} from '#/features/accounting/voucher-math.ts'
import { LineUnitSelect } from '#/features/inventory/components/line-unit-select.tsx'
import { MasterLookup } from '#/features/app-shell/components/master-lookup.tsx'
import { useIsMobile } from '#/hooks/use-mobile.ts'
import { formatInr } from '#/lib/format-inr.ts'
import { cn } from '#/lib/utils.ts'

export type VoucherCell = 'quantity' | 'rate' | 'discountPercent'

type VoucherLinesGridProps = {
  lines: Array<ComputedVoucherLine>
  problems: Partial<Record<string, VoucherLineProblems>>
  stock: Partial<Record<string, LineStock>>
  itemOptions: React.ComponentProps<typeof MasterLookup>['options']
  isSales: boolean
  showsGst: boolean
  /** Quantities of the bill added up, by unit. */
  totalQuantity: string
  itemBaseUnit: (itemId: string) => string | undefined
  region: SupplyRegion
  taxMode: TaxMode
  reverseCharge: boolean
  showsLastPrices: boolean
  companyId: string | null | undefined
  partyId: string
  tracksImei: (itemId: string) => boolean
  tracksBatch: (itemId: string) => boolean
  batches: Array<BatchOption>
  onUpdateLine: (key: string, patch: Partial<VoucherLineDraft>) => void
  onSelectItem: (key: string, itemId: string) => void
  onItemPicked: (rowIndex: number) => void
  onCreateItem: (key: string) => void
  onChooseHandsets: (key: string) => void
  onRemoveLine: (key: string) => void
  onDuplicateLine: (key: string) => void
  onInsertLine: (key: string) => void
  onMoveLine: (key: string, step: -1 | 1) => void
  onRowFocus: (rowIndex: number) => void
  onCellKeyDown: (
    event: React.KeyboardEvent<HTMLInputElement>,
    rowIndex: number,
    cell: VoucherCell,
  ) => void
}

function lineGstAmount(line: ComputedVoucherLine, region: SupplyRegion) {
  return region === 'local'
    ? Number(line.cgstAmount) + Number(line.sgstAmount)
    : Number(line.igstAmount)
}

function problemText(problems: VoucherLineProblems | undefined) {
  return problems ? Object.values(problems).join(' ') : ''
}

const cellLabels: Record<VoucherCell, string> = {
  quantity: 'Quantity',
  rate: 'Rate',
  discountPercent: 'Discount',
}

/** The item lines of a bill: a grid on a computer, stacked cards on a phone. */
export function VoucherLinesGrid(props: VoucherLinesGridProps) {
  const isMobile = useIsMobile()
  return isMobile ? <LineCards {...props} /> : <LineTable {...props} />
}

/** The % or ₹ beside a discount; pressing it switches between the two. */
function DiscountUnit({
  line,
  row,
  onUpdateLine,
}: {
  line: ComputedVoucherLine
  row: number
  onUpdateLine: VoucherLinesGridProps['onUpdateLine']
}) {
  const inRupees = line.discountMode === 'amount'
  return (
    <Button
      aria-label={`Discount in ${inRupees ? 'rupees' : 'percent'}, row ${row + 1}`}
      className="w-7 shrink-0 px-0 text-muted-foreground"
      onClick={() =>
        onUpdateLine(line.key, {
          discountMode: inRupees ? 'percent' : 'amount',
        })
      }
      type="button"
      variant="ghost"
    >
      {inRupees ? '₹' : '%'}
    </Button>
  )
}

function useLineParts(props: VoucherLinesGridProps) {
  const [opened, setOpened] = React.useState<Array<string>>([])
  const errorId = (line: ComputedVoucherLine) => `line-${line.key}-error`

  const invalid = (line: ComputedVoucherLine, wrong: string | undefined) => ({
    'aria-invalid': wrong ? (true as const) : undefined,
    'aria-describedby': wrong ? errorId(line) : undefined,
  })

  const cellInput = (
    line: ComputedVoucherLine,
    rowIndex: number,
    cell: VoucherCell,
    inputProps: React.ComponentProps<typeof Input>,
  ) => (
    <Input
      {...invalid(line, props.problems[line.key]?.[cell])}
      aria-label={`${cellLabels[cell]}, row ${rowIndex + 1}`}
      data-voucher-cell={`${rowIndex}-${cell}`}
      inputMode="decimal"
      onChange={(event) =>
        props.onUpdateLine(line.key, { [cell]: event.target.value })
      }
      onFocus={() => props.onRowFocus(rowIndex)}
      onKeyDown={(event) => props.onCellKeyDown(event, rowIndex, cell)}
      value={line[cell]}
      {...inputProps}
    />
  )

  const itemLookup = (
    line: ComputedVoucherLine,
    rowIndex: number,
    appearance: 'grid' | 'default',
  ) => (
    <MasterLookup
      {...invalid(line, props.problems[line.key]?.item)}
      appearance={appearance}
      cellId={`${rowIndex}-item`}
      createAction={{
        label: 'Add new item…',
        onSelect: () => props.onCreateItem(line.key),
      }}
      emptyText="No items yet."
      onFocus={() => props.onRowFocus(rowIndex)}
      onPicked={() => props.onItemPicked(rowIndex)}
      onValueChange={(value) => props.onSelectItem(line.key, value)}
      options={props.itemOptions}
      placeholder="Select item"
      searchPlaceholder="Search name / HSN / barcode"
      title="Item lookup"
      value={line.itemId}
    />
  )

  const itemNotes = (line: ComputedVoucherLine, className?: string) => {
    const stock = props.stock[line.key]
    if (!line.itemId) return null
    const freeProblem = props.problems[line.key]?.freeQuantity
    const showsExtras =
      opened.includes(line.key) ||
      Boolean(line.note || Number(line.freeQuantity || 0) || freeProblem)
    // Stock is counted in the base unit, whatever the line is billed in.
    const stockLabel = props.itemBaseUnit(line.itemId) ?? line.unit
    return (
      <>
        <div
          className={cn(
            'flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs text-muted-foreground',
            className,
          )}
        >
          {props.tracksImei(line.itemId) ? (
            <Button
              {...invalid(line, props.problems[line.key]?.imei)}
              className="h-auto px-0"
              onClick={() => props.onChooseHandsets(line.key)}
              size="xs"
              type="button"
              variant="link"
            >
              IMEI {line.imeis?.length ?? 0} of {line.quantity || 0}
            </Button>
          ) : null}
          {props.tracksBatch(line.itemId) ? (
            <LineBatch
              batchNo={line.batchNo ?? ''}
              expiryDate={line.expiryDate ?? ''}
              isSales={props.isSales}
              onChange={(batch) => props.onUpdateLine(line.key, batch)}
              options={props.batches.filter(
                (batch) => batch.itemId === line.itemId,
              )}
              row={props.lines.findIndex((other) => other.key === line.key) + 1}
            />
          ) : null}
          {stock ? (
            <span
              className={cn(
                'tabular-nums',
                stock.short && 'font-medium text-destructive',
              )}
              role={stock.short ? 'status' : undefined}
            >
              {stock.short
                ? `Only ${stock.available} ${stockLabel} in stock`
                : `${stock.available} ${stockLabel} in stock`}
            </span>
          ) : null}
          {line.hsnCode ? <span>HSN {line.hsnCode}</span> : null}
          {props.companyId && props.showsLastPrices ? (
            <ItemPricesPopover
              companyId={props.companyId}
              itemId={line.itemId}
              kind={props.isSales ? 'sales' : 'purchases'}
              onPick={(price) =>
                props.onUpdateLine(line.key, {
                  rate: rateFromPrice(price, props.taxMode, line.gstRate),
                  discountPercent: price.discountPercent,
                  discountMode: 'percent',
                })
              }
              partyId={props.partyId}
              unit={line.unit}
            />
          ) : null}
          {showsExtras ? null : (
            <Button
              className="h-auto px-0"
              onClick={() => setOpened((keys) => [...keys, line.key])}
              size="xs"
              type="button"
              variant="link"
            >
              Description, free qty
            </Button>
          )}
        </div>
        {showsExtras ? (
          <div className={cn('flex items-center gap-2 py-1', className)}>
            <Input
              aria-label={`Description of ${line.itemName}`}
              className="min-w-0 flex-1"
              maxLength={500}
              onChange={(event) =>
                props.onUpdateLine(line.key, { note: event.target.value })
              }
              placeholder="Description"
              value={line.note ?? ''}
            />
            <label className="flex shrink-0 items-center gap-1.5 text-xs text-muted-foreground">
              Free
              <Input
                {...invalid(line, freeProblem)}
                aria-label={`Free quantity of ${line.itemName}`}
                className="w-16 text-right tabular-nums"
                inputMode="decimal"
                onChange={(event) =>
                  props.onUpdateLine(line.key, {
                    freeQuantity: event.target.value,
                  })
                }
                placeholder="0"
                value={
                  line.freeQuantity === '0' ? '' : (line.freeQuantity ?? '')
                }
              />
            </label>
          </div>
        ) : null}
      </>
    )
  }

  const total = (line: ComputedVoucherLine) =>
    formatInr(props.reverseCharge ? line.taxableAmount : line.lineTotal)

  const removeButton = (line: ComputedVoucherLine, rowIndex: number) => (
    <LineMenu
      last={rowIndex === props.lines.length - 1}
      lineKey={line.key}
      onDuplicateLine={props.onDuplicateLine}
      onInsertLine={props.onInsertLine}
      onMoveLine={props.onMoveLine}
      onRemoveLine={props.onRemoveLine}
      row={rowIndex}
    />
  )

  return { cellInput, errorId, itemLookup, itemNotes, removeButton, total }
}

function LineCards(props: VoucherLinesGridProps) {
  const { cellInput, errorId, itemLookup, itemNotes, removeButton, total } =
    useLineParts(props)
  return (
    <ul
      className="flex flex-col divide-y rounded-lg bg-card shadow-(--elevation-1)"
      data-ui="data"
    >
      {props.lines.map((line, rowIndex) => (
        <li className="flex flex-col gap-2 p-3" key={line.key}>
          <div className="flex items-center gap-1">
            <div className="min-w-0 flex-1">
              {itemLookup(line, rowIndex, 'default')}
            </div>
            {line.itemId ? removeButton(line, rowIndex) : null}
          </div>
          {itemNotes(line)}
          {line.itemId ? (
            <>
              <div className="grid grid-cols-[1fr_1.2fr_1.3fr] gap-2">
                {(['quantity', 'rate', 'discountPercent'] as const).map(
                  (cell) => (
                    <label
                      className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground"
                      key={cell}
                    >
                      {cell === 'quantity'
                        ? `Qty (${line.unit})`
                        : cellLabels[cell]}
                      <span className="flex items-center">
                        {cellInput(line, rowIndex, cell, {
                          className: 'min-w-0 text-right tabular-nums',
                        })}
                        {cell === 'discountPercent' ? (
                          <DiscountUnit
                            line={line}
                            onUpdateLine={props.onUpdateLine}
                            row={rowIndex}
                          />
                        ) : null}
                      </span>
                    </label>
                  ),
                )}
              </div>
              <div className="flex items-center justify-between gap-3 text-xs text-muted-foreground tabular-nums">
                <LineUnitSelect
                  line={line}
                  onChange={(patch) => props.onUpdateLine(line.key, patch)}
                  row={rowIndex}
                />
                {props.showsGst ? (
                  <LineGstRate
                    onChange={(gstRate) =>
                      props.onUpdateLine(line.key, { gstRate })
                    }
                    row={rowIndex}
                    value={line.gstRate}
                  />
                ) : null}
                <span className="mr-auto">
                  {props.showsGst
                    ? `${formatInr(line.taxableAmount)} + GST ${formatInr(lineGstAmount(line, props.region))}`
                    : ''}
                </span>
                <span className="text-sm font-medium text-foreground">
                  {total(line)}
                </span>
              </div>
            </>
          ) : null}
          <FieldError id={errorId(line)}>
            {problemText(props.problems[line.key])}
          </FieldError>
        </li>
      ))}
    </ul>
  )
}

function LineTable(props: VoucherLinesGridProps) {
  const { cellInput, errorId, itemLookup, itemNotes, removeButton, total } =
    useLineParts(props)
  const [columnWidths, setColumnWidths] = useVoucherColumnWidths()
  const { problems, region, showsGst } = props
  const columns: Array<{ column: VoucherColumn; label: string }> = [
    { column: 'item', label: 'Item' },
    { column: 'qty', label: 'Qty' },
    { column: 'unit', label: 'Unit' },
    { column: 'rate', label: 'Rate' },
    { column: 'disc', label: 'Discount' },
  ]
  if (showsGst) {
    columns.push(
      { column: 'taxable', label: 'Taxable' },
      { column: 'gst', label: region === 'local' ? 'GST' : 'IGST' },
    )
  }
  columns.push({ column: 'total', label: 'Total' })
  const sum = (amount: (line: ComputedVoucherLine) => string) =>
    props.lines
      .filter((line) => line.itemId)
      .reduce((total_, line) => total_.plus(amount(line) || 0), new Decimal(0))
      .toFixed(2)
  const [hidden, toggleColumn] = useHiddenColumns()
  // A column holding a figure that counts is never hidden, and stays shown
  // while the bill is open: retyping a figure must not take the box away.
  const used = React.useRef<Partial<Record<VoucherColumn, boolean>>>({})
  if (props.lines.some((line) => (line.unitFactor || '1') !== '1')) {
    used.current.unit = true
  }
  if (props.lines.some((line) => Number(line.discountPercent) > 0)) {
    used.current.disc = true
  }
  const inUse = used.current
  const off = hidden.filter((column) => !inUse[column])
  const wrongCell = (wrong: string | undefined) =>
    wrong ? 'ring-1 ring-destructive ring-inset' : undefined

  return (
    <div
      className={cn(
        'overflow-x-auto rounded-md border border-border bg-card [&_tbody_tr]:bg-card [&_tfoot_td]:px-2 [&_tfoot_td]:py-2.5 [&_thead_th]:bg-card',
        off.includes('unit') && '[&_[data-voucher-col=unit]]:hidden',
        off.includes('disc') && '[&_[data-voucher-col=disc]]:hidden',
        off.includes('taxable') && '[&_[data-voucher-col=taxable]]:hidden',
      )}
      data-ui="data"
      data-voucher-grid
    >
      <Table
        style={{
          minWidth: gridMinWidth(
            columnWidths,
            columns
              .map(({ column }) => column)
              .filter((column) => !(off as Array<string>).includes(column)),
          ),
        }}
      >
        <TableHeader>
          <TableRow className="hover:bg-transparent">
            <TableHead
              className="text-center"
              data-voucher-col="index"
              style={{ width: INDEX_WIDTH }}
            >
              #
            </TableHead>
            {columns.map(({ column, label }) => (
              <VoucherColumnHead
                column={column}
                key={column}
                label={label}
                onWidthsChange={setColumnWidths}
                widths={columnWidths}
              />
            ))}
            <TableHead
              data-voucher-col="actions"
              // Takes the slack once the item column has a set width.
              style={columnWidths.item ? { width: 'auto' } : undefined}
            >
              <ColumnChooser
                columns={columns}
                hidden={off}
                locked={inUse}
                onToggle={toggleColumn}
              />
            </TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {props.lines.map((line, rowIndex) => {
            const wrong = problems[line.key]
            const cells: Array<{
              column: VoucherColumn
              cell: VoucherCell
            }> = [
              { column: 'qty', cell: 'quantity' },
              { column: 'rate', cell: 'rate' },
              { column: 'disc', cell: 'discountPercent' },
            ]
            const [quantityCell, ...priceCells] = cells.map(
              ({ column, cell }) => (
                <TableCell
                  className={wrongCell(wrong?.[cell])}
                  data-voucher-col={column}
                  data-voucher-grid-cell
                  key={cell}
                >
                  <div className="flex items-center">
                    {cellInput(line, rowIndex, cell, {
                      className: 'min-w-0 tabular-nums',
                      variant: 'grid',
                      ...{ 'data-voucher-grid-control': '' },
                    })}
                    {cell === 'discountPercent' && line.itemId ? (
                      <DiscountUnit
                        line={line}
                        onUpdateLine={props.onUpdateLine}
                        row={rowIndex}
                      />
                    ) : null}
                  </div>
                </TableCell>
              ),
            )
            return (
              <TableRow key={line.key}>
                <TableCell
                  className="text-center text-sm text-muted-foreground tabular-nums"
                  data-voucher-col="index"
                >
                  {rowIndex + 1}
                </TableCell>
                <TableCell
                  className={wrongCell(wrong?.item ?? wrong?.imei)}
                  data-voucher-col="item"
                  data-voucher-grid-cell
                >
                  <div className="flex min-w-0 flex-col gap-0.5 py-1">
                    {itemLookup(line, rowIndex, 'grid')}
                    {itemNotes(line, 'px-2')}
                    {wrong ? (
                      <div className="px-2 pb-1 whitespace-normal">
                        <FieldError id={errorId(line)}>
                          {problemText(wrong)}
                        </FieldError>
                      </div>
                    ) : null}
                  </div>
                </TableCell>
                {quantityCell}
                <TableCell
                  className="px-2! text-sm text-muted-foreground"
                  data-voucher-col="unit"
                >
                  {line.itemId ? (
                    <LineUnitSelect
                      className="w-full"
                      line={line}
                      onChange={(patch) => props.onUpdateLine(line.key, patch)}
                      row={rowIndex}
                    />
                  ) : null}
                </TableCell>
                {priceCells}
                {showsGst ? (
                  <>
                    <TableCell
                      className="text-sm tabular-nums"
                      data-voucher-col="taxable"
                    >
                      {line.itemId ? formatInr(line.taxableAmount) : null}
                    </TableCell>
                    <TableCell
                      className="text-sm tabular-nums"
                      data-voucher-col="gst"
                    >
                      {line.itemId ? (
                        <div className="flex flex-col items-end gap-1">
                          {formatInr(lineGstAmount(line, region))}
                          <LineGstRate
                            onChange={(gstRate) =>
                              props.onUpdateLine(line.key, { gstRate })
                            }
                            row={rowIndex}
                            value={line.gstRate}
                          />
                        </div>
                      ) : null}
                    </TableCell>
                  </>
                ) : null}
                <TableCell
                  className="text-sm font-medium tabular-nums"
                  data-voucher-col="total"
                >
                  {line.itemId ? total(line) : null}
                </TableCell>
                <TableCell className="text-center" data-voucher-col="actions">
                  {line.itemId || props.lines.length > 1
                    ? removeButton(line, rowIndex)
                    : null}
                </TableCell>
              </TableRow>
            )
          })}
        </TableBody>
        <TableFooter className="bg-card">
          <TableRow className="hover:bg-transparent">
            <TableCell data-voucher-col="index" />
            <TableCell className="font-medium">Total</TableCell>
            <TableCell className="text-right font-medium tabular-nums">
              {props.totalQuantity}
            </TableCell>
            <TableCell data-voucher-col="unit" />
            <TableCell data-voucher-col="rate" />
            <TableCell data-voucher-col="disc" />
            {showsGst ? (
              <>
                <TableCell
                  className="text-right font-medium tabular-nums"
                  data-voucher-col="taxable"
                >
                  {formatInr(sum((line) => line.taxableAmount))}
                </TableCell>
                <TableCell className="text-right font-medium tabular-nums">
                  {formatInr(
                    sum((line) => String(lineGstAmount(line, region))),
                  )}
                </TableCell>
              </>
            ) : null}
            <TableCell className="text-right font-medium tabular-nums">
              {formatInr(
                sum((line) =>
                  props.reverseCharge ? line.taxableAmount : line.lineTotal,
                ),
              )}
            </TableCell>
            <TableCell />
          </TableRow>
        </TableFooter>
      </Table>
    </div>
  )
}
