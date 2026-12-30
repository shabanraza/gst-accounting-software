import * as React from 'react'

/** The value once it has stopped changing, so typing does not query per key. */
export function useDebouncedValue<T>(value: T, delay = 250) {
  const [settled, setSettled] = React.useState(value)
  React.useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delay)
    return () => window.clearTimeout(timer)
  }, [value, delay])
  return settled
}
