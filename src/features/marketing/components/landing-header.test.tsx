// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, test, vi } from 'vitest'

import { LandingHeader } from '#/features/marketing/components/landing-header.tsx'

const getSession = vi.fn()

vi.mock('#/lib/auth-client.ts', () => ({
  authClient: { getSession: () => getSession() },
}))

vi.mock('@tanstack/react-router', () => ({
  Link: ({ children }: { children: React.ReactNode }) => <a>{children}</a>,
}))

afterEach(cleanup)

describe('LandingHeader', () => {
  test('keeps the signed-out buttons when the session check cannot be reached', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    getSession.mockRejectedValue(new TypeError('Failed to fetch'))

    render(<LandingHeader />)
    await new Promise((resolve) => setTimeout(resolve, 20))

    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
    expect(screen.getByText('Start free')).toBeTruthy()
  })
})
