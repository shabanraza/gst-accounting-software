import { afterEach, describe, expect, test, vi } from 'vitest'

import { analyticsOptOutScript, trackEvent } from '#/features/analytics/events.ts'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('trackEvent', () => {
  test('sends the event name and its few allowed details to GA', () => {
    const gtag = vi.fn()
    vi.stubGlobal('window', { gtag })
    trackEvent('invoice_shared', { method: 'whatsapp' })
    trackEvent('company_created')
    expect(gtag.mock.calls).toEqual([
      ['event', 'invoice_shared', { method: 'whatsapp' }],
      ['event', 'company_created', {}],
    ])
  })

  test('does nothing without GA or on the server', () => {
    vi.stubGlobal('window', {})
    expect(() => trackEvent('company_created')).not.toThrow()
    vi.stubGlobal('window', undefined)
    expect(() => trackEvent('company_created')).not.toThrow()
  })
})

describe('analyticsOptOutScript', () => {
  function visit(search: string, stored: Map<string, string>) {
    const window: Record<string, unknown> = {}
    const localStorage = {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => void stored.set(key, value),
      removeItem: (key: string) => void stored.delete(key),
    }
    new Function('window', 'location', 'localStorage', analyticsOptOutScript('G-TEST'))(
      window,
      { search },
      localStorage,
    )
    return window['ga-disable-G-TEST'] === true
  }

  test('?analytics=off keeps this browser out until ?analytics=on', () => {
    const stored = new Map<string, string>()
    expect(visit('', stored)).toBe(false)
    expect(visit('?analytics=off', stored)).toBe(true)
    expect(visit('', stored)).toBe(true)
    expect(visit('?analytics=on', stored)).toBe(false)
    expect(visit('', stored)).toBe(false)
  })
})
