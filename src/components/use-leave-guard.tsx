import * as React from 'react'
import { useBlocker } from '@tanstack/react-router'

import { ConfirmDialog } from '#/components/confirm-dialog.tsx'

/**
 * Asks before typed work is lost: on a link or the back button, on closing the
 * tab, and through `confirmLeave` for a form that closes without navigating.
 */
export function useLeaveGuard(dirty: boolean) {
  const [pending, setPending] = React.useState<(() => void) | null>(null)
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) =>
      dirty && current.pathname !== next.pathname,
    enableBeforeUnload: dirty,
    withResolver: true,
  })
  const blocked = blocker.status === 'blocked'

  const dialog = (
    <ConfirmDialog
      confirmLabel="Leave without saving"
      description="What you typed will be lost."
      keepLabel="Keep editing"
      onClose={() => {
        setPending(null)
        if (blocked) blocker.reset()
      }}
      onConfirm={() => {
        pending?.()
        if (blocked) blocker.proceed()
      }}
      open={blocked || pending !== null}
      title="Leave without saving?"
    />
  )

  return {
    dialog,
    confirmLeave: (leave: () => void) => {
      if (dirty) setPending(() => leave)
      else leave()
    },
  }
}
