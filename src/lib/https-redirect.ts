const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]'])

/**
 * Sends a plain-http visit to the same page on https. Browsers only offer
 * secure-context APIs such as `crypto.randomUUID` over https, so pages crash
 * on plain http. Local dev hosts are left alone.
 */
export function httpsRedirect(request: Request): Response | null {
  const url = new URL(request.url)
  if (url.protocol !== 'http:' || LOCAL_HOSTS.has(url.hostname)) {
    return null
  }

  url.protocol = 'https:'
  // 308 keeps the method and body for anything that is not a plain page load.
  const status =
    request.method === 'GET' || request.method === 'HEAD' ? 301 : 308
  return Response.redirect(url.toString(), status)
}
