import type { ItemRecord } from '#/features/inventory/item-service.ts'

export type ItemFilter = 'all' | 'product' | 'service' | 'low' | 'inactive'
export type ItemSort = 'name' | 'stock' | 'value' | 'newest'

/** What an item has on hand. */
export type ItemStock = { quantity: string; value: string; isLow: boolean }

/** The items to list. Inactive ones only show when asked for or searched. */
export function selectItems(
  items: Array<ItemRecord>,
  stockById: ReadonlyMap<string, ItemStock>,
  view: { search: string; filter: ItemFilter; group: string; sort: ItemSort },
): Array<ItemRecord> {
  const text = view.search.trim().toLowerCase()
  const numberOf = (item: ItemRecord, field: 'quantity' | 'value') =>
    Number(stockById.get(item.id)?.[field] ?? 0)

  return items
    .filter((item) => {
      const inactive = item.isActive === false
      if (view.filter === 'inactive' ? !inactive : inactive && !text) {
        return false
      }
      if (view.filter === 'product' && !item.tracksInventory) return false
      if (view.filter === 'service' && item.tracksInventory) return false
      if (view.filter === 'low' && !stockById.get(item.id)?.isLow) return false
      if (view.group && item.itemGroup !== view.group) return false
      return (
        !text ||
        `${item.name} ${item.alias} ${item.hsnCode} ${item.barcode ?? ''}`
          .toLowerCase()
          .includes(text)
      )
    })
    .sort((left, right) => {
      const first =
        view.sort === 'stock'
          ? numberOf(right, 'quantity') - numberOf(left, 'quantity')
          : view.sort === 'value'
            ? numberOf(right, 'value') - numberOf(left, 'value')
            : view.sort === 'newest'
              ? right.createdAt.getTime() - left.createdAt.getTime()
              : 0
      return first || left.name.localeCompare(right.name)
    })
}

/** "120 Meter (2.4 Thaan)": the quantity, also in the second unit if any. */
export function stockLabel(item: ItemRecord, quantity: string): string {
  const main = `${Number(quantity)} ${item.baseUnit}`
  const factor = Number(item.conversionFactor)
  if (!item.alternateUnit || !(factor > 0)) return main
  return `${main} (${Number((Number(quantity) / factor).toFixed(2))} ${item.alternateUnit})`
}
