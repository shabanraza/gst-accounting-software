import type { ReactNode } from 'react'

import { RowMenu } from '#/components/list-page/row-menu.tsx'
import type { RowActions } from '#/components/list-page/row-menu.tsx'
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '#/components/ui/sheet.tsx'
import {
  Table,
  TableBody,
  TableCell,
  TableFooter,
  TableHead,
  TableHeader,
  TableRow,
} from '#/components/ui/table.tsx'
import { formatMediumDate } from '#/lib/calendar-date.ts'
import { formatInr } from '#/lib/format-inr.ts'

export type OrderView = {
  number: string
  partyName: string
  date: string
  status: ReactNode
  narration: string
  totalAmount: string
  lines: Array<{
    description: string
    quantity: string
    unit: string
    rate: string
  }>
  primary?: ReactNode
  menu?: RowActions
}

/** An opened quotation, order, challan or goods receipt. */
export function OrderViewSheet({
  order,
  onClose,
}: {
  order: OrderView | null
  onClose: () => void
}) {
  return (
    <Sheet
      onOpenChange={(open) => {
        if (!open) onClose()
      }}
      open={order !== null}
    >
      <SheetContent className="w-full gap-0 overflow-y-auto p-0 data-[side=right]:w-full data-[side=right]:sm:max-w-2xl">
        {order ? (
          <>
            <SheetHeader className="border-b px-4 py-4 sm:px-6">
              <SheetTitle className="flex items-center gap-2 pr-8 text-base">
                {order.number}
                {order.status}
              </SheetTitle>
              <SheetDescription className="text-sm">
                {order.partyName} · {formatMediumDate(order.date)}
              </SheetDescription>
            </SheetHeader>
            <div className="flex flex-col gap-5 px-4 py-5 sm:px-6">
              {order.primary || order.menu ? (
                <div className="flex flex-wrap items-center gap-2">
                  {order.primary}
                  <RowMenu
                    actions={order.menu ?? []}
                    label={`More actions for ${order.number}`}
                    variant="outline"
                  />
                </div>
              ) : null}
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Item</TableHead>
                    <TableHead className="text-right">Qty</TableHead>
                    <TableHead className="text-right">Rate</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {order.lines.map((line, index) => (
                    <TableRow key={index}>
                      <TableCell className="text-sm whitespace-normal">
                        {line.description}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {line.quantity} {line.unit}
                      </TableCell>
                      <TableCell className="text-right text-sm">
                        {formatInr(line.rate)}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
                <TableFooter>
                  <TableRow>
                    <TableCell className="text-sm" colSpan={2}>
                      Total
                    </TableCell>
                    <TableCell className="text-right text-sm">
                      {formatInr(order.totalAmount)}
                    </TableCell>
                  </TableRow>
                </TableFooter>
              </Table>
              {order.narration ? (
                <p className="text-sm text-muted-foreground">
                  {order.narration}
                </p>
              ) : null}
            </div>
          </>
        ) : null}
      </SheetContent>
    </Sheet>
  )
}
