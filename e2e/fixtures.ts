/**
 * Every test also fails on a page error, a console error or a 4xx/5xx answer.
 * A test that expects a refusal adds a pattern to `expected`.
 */
import { expect, test as base } from '@playwright/test'

export const test = base.extend<{ expected: Array<RegExp> }>({
  expected: [
    async ({ page }, use) => {
      const expected: Array<RegExp> = []
      const problems: Array<string> = []
      page.on('pageerror', (error) =>
        problems.push(`page error: ${error.message}`),
      )
      page.on('console', (message) => {
        const text = message.text()
        // Failed requests are reported below, with their address.
        if (
          message.type() === 'error' &&
          !text.startsWith('Failed to load resource')
        ) {
          problems.push(`console: ${text.slice(0, 300)}`)
        }
      })
      page.on('response', (response) => {
        if (response.status() >= 400) {
          problems.push(`${response.status()} ${response.url().split('?')[0]}`)
        }
      })
      await use(expected)
      expect(
        problems.filter(
          (problem) => !expected.some((pattern) => pattern.test(problem)),
        ),
      ).toEqual([])
    },
    { auto: true },
  ],
})

export { expect }
