// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { HsnFinder } from '#/features/tools/components/hsn-finder.tsx'
import { createHsnCodeIndex } from '#/features/tools/hsn-codes.ts'

vi.mock('sonner', () => ({ toast: { success: vi.fn(), error: vi.fn() } }))
vi.mock('#/features/tools/hsn-data-loader.ts', () => ({
  loadHsnCodeIndex: () =>
    Promise.resolve(
      createHsnCodeIndex([
        ['8517', 'Telephone sets and other apparatus'],
        ['85171300', 'Smartphones'],
      ]),
    ),
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a href="#">{children}</a>,
  useLocation: () => '',
}))

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  delete window.gtag
})

describe('HsnFinder', () => {
  test('one tap on an example searches it and counts a single search', () => {
    const gtag = vi.fn()
    window.gtag = gtag
    render(<HsnFinder />)
    const input = screen.getByLabelText<HTMLInputElement>(
      'Search HSN or SAC by product or code',
    )

    fireEvent.click(screen.getByRole('button', { name: 'saree' }))
    expect(input.value).toBe('saree')
    expect(screen.queryByRole('button', { name: 'saree' })).toBeNull()

    fireEvent.change(input, { target: { value: 'cement' } })
    expect(gtag.mock.calls).toEqual([['event', 'hsn_search', {}]])
  })

  test('a found code can be copied and the next step is offered', async () => {
    const writeText = vi.fn().mockResolvedValue(undefined)
    vi.stubGlobal('navigator', { clipboard: { writeText } })
    render(<HsnFinder />)

    fireEvent.change(
      screen.getByLabelText('Search HSN or SAC by product or code'),
      { target: { value: 'smartphone' } },
    )
    const copy = await screen.findByRole('button', {
      name: 'Copy code 85171300',
    })
    fireEvent.click(copy)

    expect(writeText).toHaveBeenCalledWith('85171300')
    expect(screen.getByRole('link', { name: /start free/i })).toBeTruthy()
  })
})
