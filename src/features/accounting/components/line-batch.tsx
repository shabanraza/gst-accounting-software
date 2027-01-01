import { Input } from '#/components/ui/input.tsx'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '#/components/ui/select.tsx'

export type BatchOption = {
  itemId: string
  batchNo: string
  expiryDate: string
  quantity: string
}

const AUTO = 'auto'

/** Which batch a line is sold from, or which batch it brings in. */
export function LineBatch({
  isSales,
  row,
  batchNo,
  expiryDate,
  options,
  onChange,
}: {
  isSales: boolean
  /** The row number, to tell the fields apart when read aloud. */
  row: number
  batchNo: string
  expiryDate: string
  options: Array<BatchOption>
  onChange: (batch: { batchNo: string; expiryDate: string }) => void
}) {
  if (!isSales) {
    return (
      <>
        <Input
          aria-label={`Batch number, row ${row}`}
          className="h-7 w-32 text-xs"
          maxLength={40}
          onChange={(event) =>
            onChange({ batchNo: event.target.value, expiryDate })
          }
          placeholder="Batch no."
          value={batchNo}
        />
        <Input
          aria-label={`Expiry date, row ${row}`}
          className="h-7 w-36 text-xs"
          onChange={(event) =>
            onChange({ batchNo, expiryDate: event.target.value })
          }
          type="date"
          value={expiryDate}
        />
      </>
    )
  }
  // Stock that never had a batch number is only ever picked automatically.
  const named = options.filter((option) => option.batchNo)
  return (
    <Select
      onValueChange={(value) => {
        const chosen = named.find((option) => option.batchNo === value)
        onChange({
          batchNo: chosen?.batchNo ?? '',
          expiryDate: chosen?.expiryDate ?? '',
        })
      }}
      value={batchNo || AUTO}
    >
      <SelectTrigger aria-label={`Batch, row ${row}`} size="sm">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value={AUTO}>Batch: soonest expiry</SelectItem>
        {named.map((option) => (
          <SelectItem key={option.batchNo} value={option.batchNo}>
            {option.batchNo} · {option.quantity} left
            {option.expiryDate ? ` · exp ${option.expiryDate}` : ''}
          </SelectItem>
        ))}
        {batchNo && !named.some((option) => option.batchNo === batchNo) ? (
          <SelectItem value={batchNo}>{batchNo}</SelectItem>
        ) : null}
      </SelectContent>
    </Select>
  )
}
