// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { ReceiptIcon } from 'lucide-react'
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest'

import { DataList } from '#/components/list-page/data-list.tsx'

type Row = { id: string; name: string }
const base = {
  columns: [
    { id: 'no', header: 'No.', cell: (row: Row) => row.id },
    { id: 'name', header: 'Name', cell: (row: Row) => row.name },
  ],
  rowKey: (row: Row) => row.id,
  rowLabel: (row: Row) => row.id,
  card: (row: Row) => ({ title: row.name }),
  empty: { title: 'No bills yet', icon: ReceiptIcon },
}

beforeAll(() => {
  window.matchMedia = vi.fn().mockReturnValue({
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  })
})
afterEach(cleanup)

describe('DataList', () => {
  it('opens a record from anywhere on its row, once', () => {
    const onOpen = vi.fn()
    render(
      <DataList {...base} onOpen={onOpen} rows={[{ id: 'A1', name: 'Asha' }]} />,
    )
    fireEvent.click(screen.getByText('Asha'))
    fireEvent.click(screen.getByRole('button', { name: 'A1' }))
    expect(onOpen).toHaveBeenCalledTimes(2)
  })

  it('does not open the record when the actions menu is used', () => {
    const onOpen = vi.fn()
    render(
      <DataList
        {...base}
        actions={() => [{ label: 'Edit', onSelect: vi.fn() }, false]}
        onOpen={onOpen}
        rows={[{ id: 'A1', name: 'Asha' }]}
      />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Actions for A1' }))
    expect(onOpen).not.toHaveBeenCalled()
  })

  it('tells an empty list, a filter with no match and a failure apart', () => {
    const { rerender } = render(<DataList {...base} rows={[]} />)
    expect(screen.getByText('No bills yet')).toBeTruthy()

    const onClear = vi.fn()
    rerender(<DataList {...base} onClearFilters={onClear} rows={[]} />)
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }))
    expect(onClear).toHaveBeenCalled()

    const onRetry = vi.fn()
    rerender(
      <DataList {...base} error={new Error('x')} onRetry={onRetry} rows={[]} />,
    )
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }))
    expect(onRetry).toHaveBeenCalled()
  })
})
