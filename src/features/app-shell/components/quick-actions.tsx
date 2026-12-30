import * as React from 'react'
import { Link, useNavigate } from '@tanstack/react-router'
import {
  BanknoteArrowDownIcon,
  BanknoteArrowUpIcon,
  FilePlusIcon,
  ShoppingCartIcon,
} from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { Kbd } from '#/components/ui/kbd.tsx'
import {
  quickActionForKey,
  visibleQuickActions,
} from '#/features/app-shell/quick-actions.ts'
import type { QuickActionKey } from '#/features/app-shell/quick-actions.ts'
import type { Capability } from '#/features/companies/membership-service.ts'

const ICONS: Record<QuickActionKey, typeof FilePlusIcon> = {
  sale: FilePlusIcon,
  purchase: ShoppingCartIcon,
  receipt: BanknoteArrowDownIcon,
  payment: BanknoteArrowUpIcon,
}

const TONES: Record<QuickActionKey, string> = {
  sale: 'var(--money-in)',
  purchase: 'var(--money-out)',
  receipt: 'var(--money-in)',
  payment: 'var(--money-out)',
}

/** Typing in a field or working in a dialog must never navigate away. */
export function isBusyTarget(target: EventTarget | null) {
  const element = target as HTMLElement | null
  if (element?.closest('input, textarea, select, [contenteditable="true"]')) {
    return true
  }
  return Boolean(document.querySelector('[role="dialog"][data-state="open"]'))
}

/** Alt+S / Alt+P / Alt+R / Alt+Y open a new sale, purchase, receipt or payment. */
export function useQuickActionShortcuts(
  capabilities: ReadonlyArray<Capability>,
) {
  const navigate = useNavigate()

  React.useEffect(() => {
    const allowed = new Set(
      visibleQuickActions(capabilities).map((action) => action.key),
    )

    function onKeyDown(event: KeyboardEvent) {
      const action = quickActionForKey(event)
      if (!action || !allowed.has(action.key) || isBusyTarget(event.target)) {
        return
      }
      event.preventDefault()
      void navigate({ to: action.to, search: action.search })
    }

    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [capabilities, navigate])
}

export function QuickActionsBar({
  capabilities,
}: {
  capabilities: ReadonlyArray<Capability>
}) {
  const actions = visibleQuickActions(capabilities)
  if (actions.length === 0) return null

  return (
    <nav
      aria-label="Quick actions"
      className="grid grid-cols-2 gap-3 lg:grid-cols-4"
    >
      {actions.map((action) => {
        const Icon = ICONS[action.key]
        return (
          <Button
            asChild
            className="h-14! justify-start gap-3 bg-card px-3 text-sm shadow-(--elevation-1) hover:shadow-(--elevation-2)"
            key={action.key}
            variant="ghost"
          >
            <Link search={action.search} to={action.to}>
              <span
                className="icon-duotone grid size-8 shrink-0 place-items-center rounded-lg bg-[color-mix(in_oklch,var(--icon-tone)_14%,transparent)]"
                style={
                  { '--icon-tone': TONES[action.key] } as React.CSSProperties
                }
              >
                <Icon className="size-4" />
              </span>
              <span className="truncate">{action.label}</span>
              <Kbd className="ml-auto hidden sm:inline-flex">
                {action.shortcut}
              </Kbd>
            </Link>
          </Button>
        )
      })}
    </nav>
  )
}
