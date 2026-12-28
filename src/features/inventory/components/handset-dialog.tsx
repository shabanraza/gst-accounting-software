import * as React from 'react'
import { PlusIcon, Trash2Icon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { Checkbox } from '#/components/ui/checkbox.tsx'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '#/components/ui/dialog.tsx'
import { Input } from '#/components/ui/input.tsx'
import { Label } from '#/components/ui/label.tsx'
import { isValidImei } from '#/features/inventory/imei.ts'
import type { ImeiPair } from '#/features/inventory/item-unit-service.ts'

type HandsetDialogProps = {
  itemName: string
  value: Array<ImeiPair>
  /** Rows to start with when receiving. */
  quantity?: string
  /** Handsets to choose from. Without it, numbers are typed or scanned in. */
  available?: Array<{ imei1: string; imei2: string }>
  /** A number already scanned, entered as the next handset's first IMEI. */
  scanned?: string
  /** Correcting one handset, so rows cannot be added or removed. */
  single?: boolean
  onSave: (imeis: Array<ImeiPair>) => void
  onClose: () => void
}

const blank = () => ({ imei1: '', imei2: '' })

/** Mounted only while open, so its rows start from the line each time. */
export function HandsetDialog({
  itemName,
  value,
  quantity,
  available,
  scanned,
  single,
  onSave,
  onClose,
}: HandsetDialogProps) {
  const [rows, setRows] = React.useState(() => {
    const filled = value.map((entry) => ({
      imei1: entry.imei1,
      imei2: entry.imei2 ?? '',
    }))
    if (scanned) filled.push({ imei1: scanned, imei2: '' })
    const wanted = Math.min(Math.max(Number(quantity) || 1, 1), 100)
    while (!available && filled.length < wanted) filled.push(blank())
    return filled
  })
  // Start at the box the next scan belongs in.
  const [startRow] = React.useState(() =>
    scanned
      ? value.length
      : Math.max(
          rows.findIndex((row) => !row.imei1),
          0,
        ),
  )
  const [scan, setScan] = React.useState('')
  const [error, setError] = React.useState<string | null>(null)
  const formRef = React.useRef<HTMLDivElement>(null)

  function setNumber(index: number, field: 'imei1' | 'imei2', next: string) {
    setRows((current) =>
      current.map((row, at) =>
        at === index ? { ...row, [field]: next.trim() } : row,
      ),
    )
  }

  // Scanners type the number and press Enter: move to the next box.
  function handleEnter(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const inputs = [...(formRef.current?.querySelectorAll('input') ?? [])]
    inputs[inputs.indexOf(event.currentTarget) + 1]?.focus()
  }

  function toggle(imei1: string, chosen: boolean) {
    const unit = available?.find((entry) => entry.imei1 === imei1)
    if (!unit) return
    setRows((current) => {
      const others = current.filter((row) => row.imei1 !== imei1)
      return chosen ? [...others, unit] : others
    })
  }

  function scanToChoose(event: React.KeyboardEvent<HTMLInputElement>) {
    if (event.key !== 'Enter') return
    event.preventDefault()
    const number = scan.trim()
    if (!number) return
    const unit = available?.find(
      (entry) => entry.imei1 === number || entry.imei2 === number,
    )
    if (!unit) {
      setError(`IMEI ${number} is not available.`)
      event.currentTarget.select()
      return
    }
    toggle(unit.imei1, true)
    setScan('')
    setError(null)
  }

  function save() {
    const filled = rows.filter((row) => row.imei1 || row.imei2)
    if (!available) {
      const wrong = filled
        .flatMap((row) => [row.imei1, ...(row.imei2 ? [row.imei2] : [])])
        .find((number) => !isValidImei(number))
      if (wrong !== undefined) {
        setError(`${wrong || 'IMEI 1'} is not a valid IMEI.`)
        return
      }
    }
    onSave(filled)
    onClose()
  }

  return (
    <Dialog onOpenChange={(open) => !open && onClose()} open>
      <DialogContent
        className="max-h-[90vh] overflow-y-auto sm:max-w-lg"
        // Not `autoFocus`: the dialog only guards focus it has seen arrive, and
        // the item lookup closing behind it would take the scanner's cursor.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          formRef.current
            ?.querySelector<HTMLInputElement>('[data-start]')
            ?.focus()
        }}
      >
        <DialogHeader>
          <DialogTitle>IMEI numbers</DialogTitle>
          <DialogDescription>{itemName}</DialogDescription>
        </DialogHeader>
        <div className="flex flex-col gap-3" ref={formRef}>
          {available ? (
            <>
              <Input
                aria-label="Scan IMEI"
                data-start
                inputMode="numeric"
                onChange={(event) => setScan(event.target.value)}
                onKeyDown={scanToChoose}
                placeholder="Scan IMEI"
                value={scan}
              />
              {available.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No handsets in stock.
                </p>
              ) : null}
              {available.map((unit) => (
                <Label
                  className="flex items-center gap-2 text-sm tabular-nums"
                  key={unit.imei1}
                >
                  <Checkbox
                    checked={rows.some((row) => row.imei1 === unit.imei1)}
                    onCheckedChange={(checked) =>
                      toggle(unit.imei1, checked === true)
                    }
                  />
                  {[unit.imei1, unit.imei2].filter(Boolean).join(' / ')}
                </Label>
              ))}
            </>
          ) : (
            <>
              {rows.map((row, index) => (
                <div className="flex items-center gap-2" key={index}>
                  <Input
                    aria-label={`Handset ${index + 1} IMEI 1`}
                    data-start={(!scanned && index === startRow) || undefined}
                    inputMode="numeric"
                    onChange={(event) =>
                      setNumber(index, 'imei1', event.target.value)
                    }
                    onKeyDown={handleEnter}
                    placeholder="IMEI 1"
                    value={row.imei1}
                  />
                  <Input
                    aria-label={`Handset ${index + 1} IMEI 2`}
                    data-start={(scanned && index === startRow) || undefined}
                    inputMode="numeric"
                    onChange={(event) =>
                      setNumber(index, 'imei2', event.target.value)
                    }
                    onKeyDown={handleEnter}
                    placeholder="IMEI 2 (optional)"
                    value={row.imei2}
                  />
                  {single ? null : (
                    <Button
                      aria-label={`Remove handset ${index + 1}`}
                      onClick={() =>
                        setRows((current) =>
                          current.filter((_, at) => at !== index),
                        )
                      }
                      size="icon"
                      type="button"
                      variant="ghost"
                    >
                      <Trash2Icon />
                    </Button>
                  )}
                </div>
              ))}
              {single ? null : (
                <Button
                  className="w-fit"
                  onClick={() => setRows((current) => [...current, blank()])}
                  size="sm"
                  type="button"
                  variant="outline"
                >
                  <PlusIcon data-icon="inline-start" />
                  Add handset
                </Button>
              )}
            </>
          )}
        </div>
        {error ? <p className="text-sm text-destructive">{error}</p> : null}
        <DialogFooter>
          <Button onClick={save} type="button">
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
