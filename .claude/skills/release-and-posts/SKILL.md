---
name: release-and-posts
description: Ship a HisaabKro release announcement: find what changed since the last release, write the GitHub release and changelog entry in plain language, take a screenshot of the feature, and draft the LinkedIn and X posts for approval. Use whenever the user says release, changelog, "publish release", "what did we ship", "post on LinkedIn or X", or starts a post with "I shipped this feature to hisaabkro.in", even if they only ask for one of the pieces.
---

# Release, changelog and posts

The owner announces what ships. Do the drafting work fast, and keep every public step behind a clear yes.

## 1. Work out what shipped
Find the last release (`gh release list`, `git tag`), then read the merged PRs and commits since (`git log`, `gh pr list --state merged`). Look at how the previous release and changelog entry were written (the changelog page on the site and the release notes) and match that structure and the version numbering, so the new one doesn't surprise anyone.
Describe changes by what a small-business owner can now do, not by file names. Leave out anything internal, unfinished or still behind a flag.

## 2. Draft
- **Release notes and changelog entry:** short sections, plain English, one line per change.
- **LinkedIn post:** first person, starting with "I shipped this feature to hisaabkro.in" when the owner's style calls for it. One feature in focus, why it helps, a link. No hashtags spam.
- **X post:** shorter, one idea.
Put the drafts in the chat for approval. Do not include analytics numbers, search data or strategy in any of it, and no claims you haven't verified on the live site.

## 3. Screenshot
Use Claude in Chrome (the owner's real Chrome), never the built-in pane. Open the live feature on hisaabkro.in, capture it with `save_to_disk`, and send it with SendUserFile. Don't screenshot real customer data; use pages that show no private numbers.

## 4. Publishing needs a yes each time
Creating a GitHub release, merging a changelog change, and posting to LinkedIn or X are public or outward-facing. Ask once for each (or once for the group, if the owner says "post both"), state exactly what will go out and where, and wait for a clear yes. Changelog code changes follow the normal flow: branch off `main`, PR, merge only on the owner's yes. After posting, report the links.

## Rules
- Never run `deploy`, `db:push` or `db:migrate`.
- Keep strategy out of the public repo and release text.
- If something in the release is not live yet, say so rather than announcing it.
