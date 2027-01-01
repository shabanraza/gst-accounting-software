/** No Worker bindings locally: attachment storage falls back to memory. */
export const env = {}
export function waitUntil(promise: Promise<unknown>) {
  void promise
}
