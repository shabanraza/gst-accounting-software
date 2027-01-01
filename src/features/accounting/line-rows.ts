import type { VoucherLineDraft } from '#/features/accounting/voucher-math.ts'

/** A copy under the line. A handset number belongs to one line only. */
export function duplicateLine<TLine extends VoucherLineDraft>(
  lines: Array<TLine>,
  key: string,
): Array<TLine> {
  return lines.flatMap((line) =>
    line.key === key
      ? [line, { ...line, key: crypto.randomUUID(), imeis: [] }]
      : [line],
  )
}

export function insertLineAbove<TLine extends VoucherLineDraft>(
  lines: Array<TLine>,
  key: string,
  blank: TLine,
): Array<TLine> {
  return lines.flatMap((line) => (line.key === key ? [blank, line] : [line]))
}

export function moveLine<TLine extends VoucherLineDraft>(
  lines: Array<TLine>,
  key: string,
  step: -1 | 1,
): Array<TLine> {
  const from = lines.findIndex((line) => line.key === key)
  const to = from + step
  if (from < 0 || to < 0 || to >= lines.length) return lines
  const next = [...lines]
  ;[next[from], next[to]] = [next[to], next[from]]
  return next
}

/** Several items at once: after what is on the bill, with one spare row. */
export function appendItemLines<TLine extends VoucherLineDraft>(
  lines: Array<TLine>,
  added: Array<TLine>,
  blank: () => TLine,
): Array<TLine> {
  return [...lines.filter((line) => line.itemId), ...added, blank()]
}
