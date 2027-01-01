import { trustedUnitFactors } from '#/features/inventory/unit-conversion.ts'

import type { ItemRepository } from '#/features/inventory/item-service.ts'

/** Looks up the items of a bill and fixes each line's conversion from them. */
export async function withItemUnitFactors<
  TLine extends { itemId: string; unit: string; unitFactor?: string },
>(
  items: Pick<ItemRepository, 'findById'>,
  lines: Array<TLine>,
  saved: ReadonlyArray<{
    itemId: string
    unit: string
    unitFactor?: string
  }> = [],
): Promise<Array<TLine>> {
  const found = await Promise.all(
    [...new Set(lines.map((line) => line.itemId))].map((id) =>
      items.findById(id),
    ),
  )
  return trustedUnitFactors(
    lines,
    new Map(found.flatMap((item) => (item ? [[item.id, item]] : []))),
    saved,
  )
}
