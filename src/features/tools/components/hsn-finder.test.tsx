// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { HsnFinder } from '#/features/tools/components/hsn-finder.tsx'

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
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
})
