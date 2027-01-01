import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { uqcForUnit } from '#/features/app-shell/data/india-masters.ts'
import { secondUnitFactor } from '#/features/inventory/unit-conversion.ts'
import { useItemsList } from '#/features/masters/use-master-data.ts'
import { cn } from '#/lib/utils.ts'

type UnitLine = { itemId: string; unit: string; unitFactor?: string }

export type LineUnitPatch = { unit: string; unitFactor: string; uqc: string }

/**
 * The unit a bill line is in: a choice for an item with a second unit, plain
 * text otherwise.
 */
export function LineUnitSelect({
  line,
  row,
  onChange,
  className,
}: {
  line: UnitLine
  row: number
  onChange: (patch: LineUnitPatch) => void
  className?: string
}) {
  const item = useItemsList().data.find((entry) => entry.id === line.itemId)
  const second = item ? secondUnitFactor(item) : null
  if (!item || !second || !item.alternateUnit) return line.unit
  const factors = new Map([
    [item.baseUnit, '1'],
    [item.alternateUnit, second],
  ])
  // A saved line may be in a unit the item no longer has.
  if (!factors.has(line.unit)) factors.set(line.unit, line.unitFactor || '1')
  return (
    <Select
      onValueChange={(unit) =>
        onChange({
          unit,
          unitFactor: factors.get(unit) ?? '1',
          uqc: uqcForUnit(unit),
        })
      }
      value={line.unit}
    >
      <SelectTrigger
        aria-label={`Unit, row ${row + 1}`}
        className={cn('gap-0.5 px-1.5', className)}
        size="sm"
      >
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {[...factors.keys()].map((unit) => (
          <SelectItem key={unit} value={unit}>
            {unit}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
