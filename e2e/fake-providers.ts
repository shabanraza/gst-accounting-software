/**
 * Stands in for Resend and Google's token endpoint inside the test server.
 * Sent mail is readable at `/__e2e/outbox`. The Google "account" that signs in
 * is whatever JSON profile the test put in the authorisation code.
 */
import type { Plugin } from 'vite'

export function fakeProviders(): Plugin {
  const outbox: Array<{ to: string; subject: string; html: string }> = []
  const realFetch = globalThis.fetch
  const encode = (value: string) => Buffer.from(value).toString('base64url')

  globalThis.fetch = async (input, init) => {
    const url = input instanceof Request ? input.url : String(input)
    if (url.startsWith('https://api.resend.com/emails')) {
      outbox.push(JSON.parse(String(init?.body)))
      return Response.json({ id: 'e2e' })
    }
    if (url.startsWith('https://oauth2.googleapis.com/token')) {
      const form = new URLSearchParams(String(init?.body))
      const profile = Buffer.from(form.get('code') ?? '', 'base64url')
      return Response.json({
        access_token: 'e2e',
        token_type: 'Bearer',
        id_token: `${encode('{"alg":"none"}')}.${encode(profile.toString())}.x`,
      })
    }
    return realFetch(input, init)
  }

  return {
    name: 'e2e-fake-providers',
    configureServer(server) {
      server.middlewares.use('/__e2e/outbox', (_request, response) => {
        response.setHeader('content-type', 'application/json')
        response.end(JSON.stringify(outbox))
      })
    },
  }
}
