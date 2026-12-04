import * as React from 'react'
import { Link } from '@tanstack/react-router'
import { GitBranchIcon, MenuIcon, XIcon } from 'lucide-react'

import { Button } from '#/components/ui/button.tsx'
import { NAV_LINKS, SITE } from '#/features/marketing/landing-content.ts'
import { authClient } from '#/lib/auth-client.ts'

// Every marketing page mounts its own header, so remember the last answer to
// keep the sign-in buttons from swapping on each client-side navigation.
let lastKnownHasSession = false

export function LandingHeader() {
  const [hasSession, setHasSession] = React.useState(lastKnownHasSession)
  const [menuOpen, setMenuOpen] = React.useState(false)

  React.useEffect(() => {
    let cancelled = false
    authClient.getSession().then(
      (session) => {
        lastKnownHasSession = Boolean(session.data)
        if (!cancelled) setHasSession(lastKnownHasSession)
      },
      // Offline or blocked: the header just stays as it was.
      () => undefined,
    )
    return () => {
      cancelled = true
    }
  }, [])

  return (
    <header
      className="sticky top-0 z-40 bg-shell-canvas/90 backdrop-blur-md"
      data-app-header=""
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-4 px-4">
        <Link
          className="font-heading text-base font-semibold tracking-tight text-foreground"
          hash="top"
          to="/"
        >
          {SITE.name}
        </Link>

        <nav
          aria-label="Primary"
          className="hidden items-center gap-5 md:flex"
        >
          {NAV_LINKS.map((link) => (
            <Link
              key={link.label}
              className="text-sm text-muted-foreground transition-colors duration-(--duration-fast) ease-(--ease-precise) hover:text-foreground"
              hash={link.hash}
              to={link.to}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="flex items-center gap-2">
          <Button asChild size="sm" variant="ghost">
            <a
              href={SITE.githubUrl}
              rel="noreferrer"
              target="_blank"
            >
              <GitBranchIcon data-icon="inline-start" />
              GitHub
            </a>
          </Button>
          {hasSession ? (
            <Button asChild size="sm">
              <Link to="/app/dashboard">Open dashboard</Link>
            </Button>
          ) : (
            <>
              <Button asChild className="hidden sm:inline-flex" size="sm" variant="ghost">
                <Link to="/login">Sign in</Link>
              </Button>
              <Button asChild size="sm">
                <Link to="/signup">Start free</Link>
              </Button>
            </>
          )}
          <Button
            aria-expanded={menuOpen}
            aria-label={menuOpen ? 'Close menu' : 'Open menu'}
            className="md:hidden"
            onClick={() => setMenuOpen((open) => !open)}
            size="icon-sm"
            variant="ghost"
          >
            {menuOpen ? <XIcon /> : <MenuIcon />}
          </Button>
        </div>
      </div>

      {menuOpen ? (
        <nav
          aria-label="Mobile"
          className="flex flex-col gap-1 border-t border-border px-4 py-3 md:hidden"
        >
          {NAV_LINKS.map((link) => (
            <Link
              key={link.label}
              className="rounded-md px-2 py-2 text-sm text-foreground hover:bg-muted"
              hash={link.hash}
              onClick={() => setMenuOpen(false)}
              to={link.to}
            >
              {link.label}
            </Link>
          ))}
        </nav>
      ) : null}
    </header>
  )
}
