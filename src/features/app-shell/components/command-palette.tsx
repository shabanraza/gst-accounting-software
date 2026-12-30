import * as React from 'react'
import { useNavigate } from '@tanstack/react-router'
import { useQuery } from '@tanstack/react-query'
import { PlusIcon } from 'lucide-react'

import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from '#/components/ui/command.tsx'
import {
  appNav,
  filterAppNav,
  navCreateActions,
} from '#/features/app-shell/data/app-shell-nav.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { useTRPC } from '#/integrations/trpc/react.ts'

import type {
  AppNavItem,
  NavCreateAction,
} from '#/features/app-shell/data/app-shell-nav.ts'
import type { Capability } from '#/features/companies/membership-service.ts'

function flattenNavItems(capabilities: Array<Capability>) {
  return filterAppNav(appNav, capabilities).flatMap((section) =>
    section.kind === 'link'
      ? [{ label: section.label, path: section.path, icon: section.icon }]
      : section.items,
  )
}

type CommandPaletteProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
}

export function CommandPalette({ open, onOpenChange }: CommandPaletteProps) {
  const navigate = useNavigate()
  const trpc = useTRPC()
  const { companyId, isReady, capabilities } = useWorkspace()
  const navItems = React.useMemo(
    () => flattenNavItems(capabilities),
    [capabilities],
  )

  React.useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'k' && (event.metaKey || event.ctrlKey)) {
        event.preventDefault()
        onOpenChange(!open)
      }
    }
    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [onOpenChange, open])

  const partiesQuery = useQuery({
    ...trpc.parties.list.queryOptions({
      companyId: companyId!,
    }),
    enabled: Boolean(companyId) && isReady,
  })
  const itemsQuery = useQuery({
    ...trpc.inventory.listItems.queryOptions({
      companyId: companyId!,
    }),
    enabled: Boolean(companyId) && isReady,
  })

  const [search, setSearch] = React.useState('')
  // Match over the whole list first: only a few are shown at a time.
  const matching = <T extends { name: string }>(rows: Array<T> | undefined) =>
    (rows ?? [])
      .filter((row) =>
        row.name.toLowerCase().includes(search.trim().toLowerCase()),
      )
      .slice(0, 8)
  const parties = matching(partiesQuery.data)
  const items = matching(itemsQuery.data)

  function close() {
    onOpenChange(false)
    setSearch('')
  }

  function go(to: AppNavItem['path']) {
    close()
    void navigate({ to })
  }

  function create({ to, search }: Pick<NavCreateAction, 'to' | 'search'>) {
    close()
    void navigate({ to, search })
  }

  return (
    <CommandDialog onOpenChange={onOpenChange} open={open}>
      <CommandInput
        onValueChange={setSearch}
        placeholder="Search pages, customers, items…"
        value={search}
      />
      <CommandList>
        <CommandEmpty>No results found.</CommandEmpty>
        <CommandGroup heading="Quick create">
          {navCreateActions(capabilities).map((action) => (
            <CommandItem
              key={action.label}
              onSelect={() => create(action)}
              value={`add ${action.label}`}
            >
              <PlusIcon />
              {action.label}
            </CommandItem>
          ))}
        </CommandGroup>
        <CommandSeparator />
        <CommandGroup heading="Go to">
          {navItems.map((item) => {
            const Icon = item.icon
            return (
              <CommandItem
                key={item.path}
                onSelect={() => go(item.path)}
                value={`nav ${item.label}`}
              >
                <Icon />
                {item.label}
              </CommandItem>
            )
          })}
        </CommandGroup>
        {parties.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Customers & suppliers">
              {parties.map((party) => (
                <CommandItem
                  key={party.id}
                  onSelect={() => go('/app/masters/parties')}
                  value={`party ${party.name}`}
                >
                  {party.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}
        {items.length > 0 ? (
          <>
            <CommandSeparator />
            <CommandGroup heading="Items">
              {items.map((item) => (
                <CommandItem
                  key={item.id}
                  onSelect={() => go('/app/masters/items')}
                  value={`item ${item.name}`}
                >
                  {item.name}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        ) : null}
      </CommandList>
    </CommandDialog>
  )
}
