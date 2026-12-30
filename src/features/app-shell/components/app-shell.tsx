import { useQueryClient } from '@tanstack/react-query'
import * as React from 'react'
import { Link, useNavigate, useRouterState } from '@tanstack/react-router'
import {
  Building2Icon,
  ChevronRightIcon,
  ChevronsUpDownIcon,
  MoonStarIcon,
  PlusIcon,
  SearchIcon,
  SunMediumIcon,
} from 'lucide-react'

import { Avatar, AvatarFallback } from '#/components/ui/avatar.tsx'
import { Button } from '#/components/ui/button.tsx'
import { Kbd } from '#/components/ui/kbd.tsx'
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from '#/components/ui/collapsible.tsx'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuShortcut,
  DropdownMenuTrigger,
} from '#/components/ui/dropdown-menu.tsx'
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupContent,
  SidebarHeader,
  SidebarInset,
  SidebarMenu,
  SidebarMenuAction,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarProvider,
  SidebarRail,
  SidebarSeparator,
  SidebarTrigger,
} from '#/components/ui/sidebar.tsx'
import {
  appNav,
  filterAppNav,
  isAppNavPathActive,
  navLinkActiveOptions,
} from '#/features/app-shell/data/app-shell-nav.ts'
import type {
  AppNavItem,
  AppNavSection,
} from '#/features/app-shell/data/app-shell-nav.ts'
import type { Capability } from '#/features/companies/membership-service.ts'
import { CommandPalette } from '#/features/app-shell/components/command-palette.tsx'
import { useTheme } from '#/features/app-shell/use-theme.ts'
import { useWorkspace } from '#/features/app-shell/workspace-context.tsx'
import { clearAppAccess } from '#/features/app-shell/app-access.ts'
import { visibleQuickActions } from '#/features/app-shell/quick-actions.ts'
import { useQuickActionShortcuts } from '#/features/app-shell/components/quick-actions.tsx'
import { HelpMenu } from '#/features/support/components/help-menu.tsx'
import { useAskAiShortcut } from '#/features/assistant/components/use-ask-ai-shortcut.ts'
import { currentFinancialYearStart } from '#/lib/gst-period.ts'
import { financialYearLabel } from '#/lib/list-period.ts'
import { authClient } from '#/lib/auth-client.ts'

/** The "+" beside a menu entry that starts a new one. */
function NavCreateLink({
  capabilities,
  create,
}: {
  capabilities: Array<Capability>
  create: AppNavItem['create']
}) {
  return create && capabilities.includes(create.capability) ? (
    <SidebarMenuAction asChild>
      <Link
        aria-label={create.label}
        search={create.search}
        title={create.label}
        to={create.to}
      >
        <PlusIcon />
      </Link>
    </SidebarMenuAction>
  ) : null
}

function NavItemButton({
  capabilities,
  item,
  pathname,
}: {
  capabilities: Array<Capability>
  item: AppNavItem
  pathname: string
}) {
  const Icon = item.icon

  return (
    <SidebarMenuItem>
      <SidebarMenuButton
        asChild
        isActive={isAppNavPathActive(pathname, item.path)}
        tooltip={item.label}
      >
        <Link activeOptions={navLinkActiveOptions(item.path)} to={item.path}>
          <Icon />
          <span>{item.label}</span>
        </Link>
      </SidebarMenuButton>
      <NavCreateLink capabilities={capabilities} create={item.create} />
    </SidebarMenuItem>
  )
}

function CollapsibleNavGroup({
  group,
  pathname,
  capabilities,
}: {
  capabilities: Array<Capability>
  group: Extract<AppNavSection, { kind: 'group' }>
  pathname: string
}) {
  const isGroupActive = group.items.some((item) =>
    isAppNavPathActive(pathname, item.path),
  )
  const [open, setOpen] = React.useState(isGroupActive)
  const Icon = group.icon

  React.useEffect(() => {
    setOpen(isGroupActive)
  }, [isGroupActive])

  return (
    <Collapsible
      className="group/collapsible"
      key={group.label}
      onOpenChange={setOpen}
      open={open}
    >
      <SidebarMenuItem>
        <CollapsibleTrigger asChild>
          <SidebarMenuButton tooltip={group.label}>
            <Icon />
            <span>{group.label}</span>
            <ChevronRightIcon className="ml-auto transition-transform duration-200 group-data-[state=open]/collapsible:rotate-90" />
          </SidebarMenuButton>
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub>
            {group.items.map((item) => {
              const ItemIcon = item.icon

              return (
                <SidebarMenuSubItem key={item.path}>
                  <SidebarMenuSubButton
                    asChild
                    className={item.create && 'pr-7'}
                    isActive={isAppNavPathActive(pathname, item.path)}
                  >
                    <Link
                      activeOptions={navLinkActiveOptions(item.path)}
                      to={item.path}
                    >
                      <ItemIcon />
                      <span>{item.label}</span>
                    </Link>
                  </SidebarMenuSubButton>
                  <NavCreateLink
                    capabilities={capabilities}
                    create={item.create}
                  />
                </SidebarMenuSubItem>
              )
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  )
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const pathname = useRouterState({
    select: (state) => state.location.pathname,
  })
  const { data: session, isPending: isSessionPending } = authClient.useSession()
  const lastSessionRef = React.useRef(session)
  if (session) {
    lastSessionRef.current = session
  }
  const { company, companies, setActiveCompany, isReady, capabilities } =
    useWorkspace()
  useQuickActionShortcuts(capabilities)
  const visibleNav = React.useMemo(
    () => filterAppNav(appNav, capabilities),
    [capabilities],
  )
  const lastCompanyRef = React.useRef(company)
  if (company) {
    lastCompanyRef.current = company
  }
  const displayCompany = company ?? lastCompanyRef.current
  const { isDark, toggle, mounted: themeMounted } = useTheme()
  const [paletteOpen, setPaletteOpen] = React.useState(false)
  useAskAiShortcut()
  const displayUser = session?.user ?? lastSessionRef.current?.user
  const userName = displayUser?.name ?? (isSessionPending ? '…' : 'Guest')
  const userEmail =
    displayUser?.email ?? (isSessionPending ? '…' : 'Sign in to sync')
  const userInitials = displayUser?.name
    ? displayUser.name
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((part) => part.charAt(0).toUpperCase())
        .join('') || (isSessionPending ? '…' : 'G')
    : isSessionPending
      ? '…'
      : 'G'

  async function handleSignOut() {
    await authClient.signOut()
    clearAppAccess(queryClient)
    void navigate({ to: '/login' })
  }

  const scrollRef = React.useRef<HTMLDivElement>(null)
  const [scrolled, setScrolled] = React.useState(false)
  React.useEffect(() => {
    const node = scrollRef.current
    if (!node) return
    const handleScroll = () => setScrolled(node.scrollTop > 4)
    handleScroll()
    node.addEventListener('scroll', handleScroll, { passive: true })
    return () => node.removeEventListener('scroll', handleScroll)
  }, [pathname])

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SidebarProvider>
        <Sidebar
          className="print:hidden"
          collapsible="icon"
          data-ui="chrome"
          variant="inset"
        >
          <SidebarHeader>
            <SidebarMenu>
              <SidebarMenuItem>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SidebarMenuButton size="lg" tooltip="Switch business">
                      <div className="grid size-8 shrink-0 place-items-center rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                        <Building2Icon className="size-4" />
                      </div>
                      <div className="grid flex-1 text-left leading-tight">
                        <span className="truncate font-medium">
                          {displayCompany?.tradeName ??
                            (isReady ? 'No business' : 'Loading…')}
                        </span>
                        <span className="truncate text-muted-foreground">
                          {displayCompany
                            ? financialYearLabel(currentFinancialYearStart())
                            : 'Workspace'}
                        </span>
                      </div>
                      <ChevronsUpDownIcon className="ml-auto" />
                    </SidebarMenuButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56">
                    <DropdownMenuGroup>
                      {companies.map((entry) => (
                        <DropdownMenuItem
                          key={entry.id}
                          onClick={() => void setActiveCompany(entry.id)}
                        >
                          {entry.tradeName}
                        </DropdownMenuItem>
                      ))}
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem asChild>
                        <Link to="/onboarding">Add a business</Link>
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarHeader>
          <SidebarSeparator />
          <SidebarContent>
            <SidebarGroup>
              <SidebarGroupContent>
                <SidebarMenu>
                  {visibleNav.map((section) =>
                    section.kind === 'link' ? (
                      <NavItemButton
                        capabilities={capabilities}
                        key={section.path}
                        item={section}
                        pathname={pathname}
                      />
                    ) : (
                      <CollapsibleNavGroup
                        capabilities={capabilities}
                        group={section}
                        key={section.label}
                        pathname={pathname}
                      />
                    ),
                  )}
                </SidebarMenu>
              </SidebarGroupContent>
            </SidebarGroup>
          </SidebarContent>
          <SidebarSeparator />
          <SidebarFooter>
            <SidebarMenu>
              <SidebarMenuItem>
                <DropdownMenu>
                  <DropdownMenuTrigger asChild>
                    <SidebarMenuButton size="lg" tooltip="User menu">
                      <Avatar className="size-8 rounded-lg">
                        <AvatarFallback className="rounded-lg bg-sidebar-primary text-sidebar-primary-foreground">
                          {userInitials}
                        </AvatarFallback>
                      </Avatar>
                      <div className="grid flex-1 text-left leading-tight">
                        <span className="truncate font-medium">{userName}</span>
                        <span className="truncate text-muted-foreground">
                          {userEmail}
                        </span>
                      </div>
                      <ChevronsUpDownIcon className="ml-auto" />
                    </SidebarMenuButton>
                  </DropdownMenuTrigger>
                  <DropdownMenuContent align="start" className="w-56">
                    <DropdownMenuGroup>
                      <DropdownMenuItem asChild>
                        <Link to="/app/settings">Account</Link>
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                    <DropdownMenuSeparator />
                    <DropdownMenuGroup>
                      <DropdownMenuItem onClick={() => void handleSignOut()}>
                        Sign out
                      </DropdownMenuItem>
                    </DropdownMenuGroup>
                  </DropdownMenuContent>
                </DropdownMenu>
              </SidebarMenuItem>
            </SidebarMenu>
          </SidebarFooter>
          <SidebarRail />
        </Sidebar>
        <SidebarInset className="min-h-0 min-w-0 overflow-hidden">
          <header
            className="sticky top-0 z-10 flex h-11 shrink-0 items-center gap-1 bg-background px-2 transition-colors duration-(--duration-base) sm:gap-2 sm:px-3 print:hidden"
            data-app-header=""
            data-scrolled={scrolled}
          >
            <SidebarTrigger className="-ml-1" />
            <div className="flex-1" />
            <Button
              aria-label="Search"
              className="gap-2"
              onClick={() => setPaletteOpen(true)}
              size="sm"
              variant="outline"
            >
              <SearchIcon data-icon="inline-start" />
              <span className="hidden sm:inline">Search</span>
              <Kbd className="hidden sm:inline-flex">⌘K</Kbd>
            </Button>
            <Button
              aria-label={
                isDark ? 'Switch to light theme' : 'Switch to dark theme'
              }
              onClick={toggle}
              size="sm"
              variant="outline"
            >
              {themeMounted ? (
                isDark ? (
                  <SunMediumIcon data-icon="inline-start" />
                ) : (
                  <MoonStarIcon data-icon="inline-start" />
                )
              ) : (
                <MoonStarIcon data-icon="inline-start" />
              )}
              <span className="hidden md:inline">
                {themeMounted ? (isDark ? 'Light' : 'Dark') : 'Theme'}
              </span>
            </Button>
            <HelpMenu />
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button aria-label="New" variant="default">
                  <PlusIcon data-icon="inline-start" />
                  <span className="hidden sm:inline">New</span>
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <DropdownMenuGroup>
                  {visibleQuickActions(capabilities).map((action) => (
                    <DropdownMenuItem asChild key={action.key}>
                      <Link search={action.search} to={action.to}>
                        {action.label}
                        <DropdownMenuShortcut>
                          {action.shortcut}
                        </DropdownMenuShortcut>
                      </Link>
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuGroup>
              </DropdownMenuContent>
            </DropdownMenu>
          </header>
          <div
            className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto"
            ref={scrollRef}
          >
            {children}
          </div>
        </SidebarInset>
      </SidebarProvider>
      <CommandPalette onOpenChange={setPaletteOpen} open={paletteOpen} />
    </div>
  )
}
