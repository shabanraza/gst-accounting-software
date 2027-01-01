---
name: ship-feature
description: Use after building any feature or fix in HisaabKro, before opening a pull request or merging - runs tests, end-to-end and real browser testing, and a QA code review, fixes what they find, then publishes.
---

# Ship a feature

The owner asked for this after every feature. Do the steps in order. A step that
fails or cannot run is reported, never skipped quietly.

## 1. Checks

- `bun run test`, `bun run build`, and `npx eslint <changed paths>` (plain
  `bun run lint` can run out of memory).
- No new TypeScript errors compared with `main` (`npx tsc --noEmit`; the repo
  already has some).

## 2. End-to-end test cases

- Write the cases for the feature first: the normal path, edit, cancel, a
  refused input, and the effect on stock, ledgers, GST and reports.
- Add them to `e2e/` so they run again for later features, then run the whole
  of `e2e/` with `bun run e2e`.

## 3. Real browser testing

- Drive the running app in Chromium at 1440px and 375px.
- Use every new control as a person would and look at the screenshots. Check
  for page errors, failed requests, sideways scroll and overlapping elements.
- Use a local copy with sample data. Never create test data in a real
  company on production.

## 4. QA code review

- A reviewer that did not write the code reads the whole diff against `main`:
  money and stock correctness, `company_id` on every query, capability checks,
  atomic posting, uploads, migration safety, CLAUDE.md rules.

## 5. Fix

- Fix every real finding, with a failing test first for behaviour bugs, then
  run steps 1-3 again for what changed. List anything left unfixed and why.

## 6. Publish

Only when steps 1-5 pass. The owner's standing approval (1 January 2027) covers
this; stop and ask if anything below does not apply.

- A migration that only adds tables, columns or indexes: apply it to the
  production database first, in one transaction with a short `lock_timeout`,
  and compare row counts before and after.
- A migration that drops, renames, rewrites or backfills data, or any other
  destructive step: ask first.
- Open the pull request, wait for its checks, merge into `main`, and confirm
  the live site loads.
- A known unfixed problem with money, stock, tax or data safety: ask first.

Report in plain words what was tested, what was found and fixed, and what was
not checked.
