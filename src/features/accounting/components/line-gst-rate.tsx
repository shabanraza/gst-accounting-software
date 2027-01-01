import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'
import { gstRateOptions } from '#/features/app-shell/data/india-masters.ts'

/** The GST slab of one line, filled from the item and changeable on the bill. */
export function LineGstRate({
  value,
  row,
  onChange,
}: {
  value: string
  row: number
  onChange: (rate: string) => void
}) {
  // A saved bill can hold a rate that is no longer offered.
  const rates: Array<string> = gstRateOptions.some((rate) => rate === value)
    ? [...gstRateOptions]
    : [value, ...gstRateOptions]
  return (
    <Select onValueChange={onChange} value={value}>
      <SelectTrigger aria-label={`GST rate, line ${row + 1}`} size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          {rates.map((rate) => (
            <SelectItem key={rate} value={rate}>
              {Number(rate)}%
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  )
}
