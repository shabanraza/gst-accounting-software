/**
 * The product steps we count in Google Analytics. Only the step and, where
 * listed, how it was done: never names, amounts, search text or other business
 * data.
 */
type AnalyticsEvents = {
  sign_up: { method: 'email' }
  company_created: undefined
  sales_invoice_created: undefined
  purchase_bill_created: undefined
  invoice_shared: { method: 'whatsapp' | 'email' }
  hsn_search: undefined
}

export function trackEvent<TName extends keyof AnalyticsEvents>(
  name: TName,
  ...details: AnalyticsEvents[TName] extends undefined
    ? []
    : [AnalyticsEvents[TName]]
) {
  if (typeof window === 'undefined') return
  window.gtag?.('event', name, details[0] ?? {})
}

const OPT_OUT_KEY = 'hisaabkro.analytics-off'

/**
 * Runs before gtag.js. Opening any page with `?analytics=off` keeps that
 * browser out of the reports (for our own devices); `?analytics=on` undoes it.
 */
export function analyticsOptOutScript(measurementId: string) {
  return `try{var k='${OPT_OUT_KEY}',q=new URLSearchParams(location.search).get('analytics');if(q==='off')localStorage.setItem(k,'1');if(q==='on')localStorage.removeItem(k);if(localStorage.getItem(k))window['ga-disable-${measurementId}']=true}catch(e){}`
}
