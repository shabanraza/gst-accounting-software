import Decimal from 'decimal.js'

type SoldLine = {
  itemId: string
  quantity: string
  unitFactor?: string
  taxableAmount: string
}

function decimal(value: string | undefined) {
  const parsed = Number(value)
  return new Decimal(Number.isFinite(parsed) ? parsed : 0)
}

/**
 * What a sales bill earns before GST: its value less discount, less what the
 * goods cost. The margin is a share of the sale; null when nothing is charged.
 */
export function billProfit(
  lines: ReadonlyArray<SoldLine>,
  billDiscount: string,
  unitCostOf: (itemId: string) => string | undefined,
): { profit: string; marginPercent: string | null } {
  const sale = lines
    .reduce((sum, line) => sum.plus(line.taxableAmount), new Decimal(0))
    .minus(decimal(billDiscount))
  const cost = lines.reduce(
    (sum, line) =>
      sum.plus(
        decimal(line.quantity)
          .mul(line.unitFactor || '1')
          .mul(decimal(unitCostOf(line.itemId))),
      ),
    new Decimal(0),
  )
  const profit = sale.minus(cost)
  return {
    profit: profit.toFixed(2),
    marginPercent: sale.gt(0)
      ? profit.div(sale).mul(100).toDecimalPlaces(1).toString()
      : null,
  }
}
