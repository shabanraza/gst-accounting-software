---
name: sentry-fix
description: Check HisaabKro's Sentry for new or regressed errors, work out the cause, fix it with a test, open a PR, and (only on the owner's yes) merge it and resolve the issue in Sentry. Use whenever the user mentions Sentry, a Sentry email or alert, "new error", "check errors", a crash or a failed page on hisaabkro.in, even if they only say "any error? fix and merge".
---

# Sentry check, fix and merge

The owner repeats this loop often: look at Sentry, fix what is real, ship it. The aim is to make it quick without ever shipping a guess to production (hisaabkro.in is live on Cloudflare Workers, and a merge to `main` deploys).

## Where things are
- Sentry org `hisaab-kro`, project `hisaabkro-web`, region URL `https://de.sentry.io`. The Sentry tools are deferred, so load them with ToolSearch first (search_issues, get_issue_details, search_issue_events, update_issue).
- Repo: `shabanraza/gst-accounting-software` (public). Read its CLAUDE.md before changing code.

## 1. Read the errors
List unresolved issues, then open each one: error text, page URL, host, first and last seen, event count, release, and where the visitors are. Compare dates with `git log` to see whether a later merge already fixed it, and with the deploy times.

## 2. Decide what is real
Say plainly which issues are real users hitting a bug and which are noise. Known noise patterns:
- Events from US data-centre cities with no real session are probably automated visitors. State this as an inference, not a fact.
- "Failed to fetch dynamically imported module" happens when a deploy replaces old asset files while a page is open. The router already reloads once, so usually no code change is needed.
- A noise filter already exists in the repo's Sentry setup; check it before adding another.
If an issue needs no code change, say so and leave the code alone.

## 3. Fix with a test first
Branch off `main`. Write the failing test, watch it fail, make the smallest change that fixes it, watch it pass. Never claim a cause is proven when you only inferred it; write "inferred" in the PR and in your report.

Checks that work on this Windows machine: `bunx vitest run <paths>`, `bunx eslint <files>`, `bunx vite build` (then `git checkout src/routeTree.gen.ts`). `bun run test` can misbehave. Some failures are old (two `mobile/` suites, timeouts in marketing tests under load, unrelated `tsc` errors). Don't touch `mobile/`. Many files use CRLF line endings, so edit with a tool or script that preserves them.
The local dev server may be blocked by Windows Application Control (`workerd.exe`). If so, don't work around it: verify with tests and the live site, and say the change was not previewed.

## 4. PR, then ask before merging
Commit and open a PR to `main` with the co-author lines the session gives. Keep strategy and analytics numbers out of the PR text. Bind the PR with the ccd_pr tools. Merging is the owner's call: ask once, with the choices "merge" or "merge and resolve the Sentry issue", and wait for a clear yes. After a merge, look once at the Cloudflare check on the merge commit (do not poll) and say whether it passed.
Mark issues resolved in Sentry only after that yes. A resolved issue reopens if it recurs, which is what you want.

## 5. Report
Plain language: each error and its count, what you think caused it and how sure you are, what changed, what you verified, what you could not verify, then one question with its choices. Never run `deploy`, `db:push` or `db:migrate`.
