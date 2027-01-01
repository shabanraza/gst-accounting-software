# Design System — "Rich Ledger, Editorial Discipline"

This is the single source of truth for where color, depth, motion, and glass
are allowed in the web app. Read it before making any UI change.

The system is a disciplined hybrid: expressive on hero/summary surfaces,
strictly restrained on dense data surfaces. The chrome is **navy blue on a
cool light canvas** (hue 262).

## Brand palette

Navy is the brand colour: `--primary` is `oklch(0.32 0.105 262)` in light mode
and a pale navy tint (`oklch(0.8 0.09 262)`) in dark mode. The semantic system
is used consistently for meaning and never decoration. Red (`--destructive`) is
reserved for losses, overdue amounts, deletes and errors:

| Token         | Meaning                         | Hue family    |
| ------------- | ------------------------------- | ------------- |
| `--money-in`  | Sales, receipts, income         | Emerald green |
| `--money-out` | Purchases, payments, expenses   | Blue          |
| `--gst`       | Tax / GST postings              | Violet        |
| `--inventory` | Stock / inventory               | Amber         |
| `--banking`   | Cash & bank (alias of `--info`) | Sky blue      |

`--money-out` is lighter and brighter than `--primary`, so an amount never reads
as a button.

Chart series (`--chart-1` … `--chart-5`) map 1:1 onto this palette, so a line
in a trend chart always carries the same meaning as the badge/icon used for it
elsewhere (e.g. sales is always emerald, purchases always blue).

## App shell

The shell is a **navy inset canvas**: the sidebar sits flat on the navy shell
(`--shell-canvas`, equal to `--sidebar`) and the workspace floats above it as a
rounded, hairline-ringed card (`variant="inset"` on `<Sidebar>`). Public
pages use the light `--hero-canvas` instead, never `--shell-canvas`.

Nav active state uses `--sidebar-active` (a lighter navy pill) with
`--sidebar-active-foreground`, never a semantic colour.

## One palette

There is a single palette — no brand-variant mechanism, no palette switcher.
Chrome values in `:root` and `.dark` are written as explicit `oklch(...)` at
hue 262; there is deliberately no brand-hue variable, so no token can silently
resolve against a hue nobody chose. The only theming axis is light/dark, driven
by the `.dark` class (see `src/features/app-shell/use-theme.ts`).

Do **not** promote a semantic hue to primary. Emerald already means money-in
and violet already means GST; reusing either as the nav/accent color destroys
the mapping in the table above.

## The hybrid rule (read this before styling anything)

**Owner's override for the dashboard:** its shortcuts, money tiles, to-do rows
and party dues are neutral. Icons sit on `bg-muted`, amounts are
`text-foreground`, and colour appears only as a signal (overdue, due soon,
change since last month). Tinting every tile read as clutter.

**Hero/summary surfaces** — dashboard priority cards, empty states,
onboarding, confirmations/toasts — get the full "Rich Ledger" treatment:
saturated semantic color, duotone icons, the larger `--radius-hero` corner
radius, soft shadows, and expressive motion (spring easing, count-up numbers,
staggered first-paint reveal).

**Dense data surfaces** — tables, ledgers, voucher entry grids, list rows —
follow "Editorial Ledger" discipline: flat, hairline-ruled (`--radius`,
tightened to `0.5rem`), color only appears when it is a real signal (a status
badge, an overdue amount), motion is fast and precise (120–180ms, no bounce,
no stagger). Never wrap a table or voucher grid in a hero surface, glass
panel, or gradient.

The hairline discipline applies to the rules **inside** a surface — table row
and header rules, voucher grid cell borders, section dividers within a card.
It does not apply to the card container itself: every `Card` is borderless and
separated from the canvas by elevation (see below). The two do different jobs —
a container edge says "this is a separate object", an internal rule says "these
are separate records" — and only the second one is Editorial discipline.

This is enforced by the existing `[data-ui='chrome']` / `[data-ui='data']`
attribute convention in `src/styles.css` — chrome is where hero styling is
allowed, data is where it is forbidden.

## List pages

Every list screen is built from `src/components/list-page/` inside
`WorkspacePage` (title, and one primary "New …" button in `actions`, `size="lg"`):

1. `SummaryStrip`: two to six totals. They cover the whole filter, so they come
   from the repository, never from the loaded rows. `alert` is for overdue only.
2. `ListToolbar`: status tabs, `PeriodFilter` (April to March year,
   `src/lib/list-period.ts`) and search on one line. Pass the search text
   through `useDebouncedValue` before querying.
3. `DataList`: the table. `onOpen` makes the whole row open the record,
   `actions` fills the "⋯" menu, `quickAction` is for a single button that
   matters more than the rest, and `card` is the row on a phone. It draws the
   loading, error, empty and no-match states; pass `onClearFilters` only while
   a filter is on.

## Radius scale

- `--radius` (`0.5rem`): default for inputs, buttons, dense cards, table
  cells — sharper than before, on purpose (Editorial discipline).
- `--radius-hero` (`1.125rem`): dashboard KPI/priority cards, empty states,
  onboarding panels only. Apply via the `[data-hero-surface]` attribute
  selector or `rounded-[var(--radius-hero)]`.

## Elevation

Card containers carry no border. Separation comes from a two-step elevation
scale defined once in `src/styles.css` — never hand-roll a `box-shadow`:

- `--elevation-1`: every `Card` (default and `size="sm"`), plus any other
  container-level surface that needs to lift off the canvas.
- `--elevation-2`: hero/summary surfaces only (`size="hero"`, which also picks
  up `--radius-hero`). Ordinary and hero cards must not sit at the same
  elevation, or the page flattens back out.

Each theme re-tints three inputs rather than redefining the scale:
`--elevation-key` (tight contact shadow), `--elevation-ambient` (wide soft
cast), and `--elevation-edge` (a 1px spread ring, transparent in light mode).

Because a shadow does almost nothing on a dark surface, the two modes reach
separation differently:

- **Light**: the canvas (`--workspace` / `--background`) is a cool light tone
  (`oklch(0.977 0.006 262)`) while `--card` stays pure white, so the card is
  already a distinct plane before the shadow is drawn; the shadow adds the lift.
  Hairlines (`--border`, `--input`) sit at `L=0.89` to stay visible on that
  canvas, and `--muted-foreground` at `L=0.5` keeps muted text above 4.5:1 on
  the muted and accent surfaces.
- **Dark**: `--card` is lighter than `--background`, and `--elevation-edge`
  adds a faint top-light ring so large card edges stay crisp. This is edge
  lighting, not a reinstated border.

## Motion

Defined once as CSS custom properties so every component reads the same
values instead of inventing new numbers:

- `--duration-fast` (120ms) / `--duration-base` (180ms) / `--duration-spring`
  (220ms).
- `--ease-precise` — snappy, no overshoot. Use for dense-surface interactions
  (row hover, focus, table sort) and anything under `[data-ui='data']`.
- `--ease-spring` — slight overshoot. Use only for hero-surface state changes
  (panel open, KPI card mount, confirmation toasts).
- First-paint stagger (dashboard priority cards only): reveal cards in
  sequence via `animation-delay`, capped at ~240ms total so the page never
  feels slow. Respect `prefers-reduced-motion` (already handled globally in
  `src/styles.css`).
- Count-up KPI numbers (`<CountUpNumber>` in `src/components/ui/count-up.tsx`)
  animate value changes over ~700ms with a spring-style ease-out curve; they
  must never be used on dense table cells, only hero KPI cards.

## Glass / blur

Reserved for exactly four places — nowhere else:

1. Command palette (`CommandDialog`, built on `DialogContent`).
2. Modals and sheets (`DialogContent`, `SheetContent`).
3. Toasts (`.cn-toast`, via `sonner`).
4. The top app bar, only once the page has scrolled
   (`[data-app-header][data-scrolled='true']`).

Popovers, selects, and dropdown menus stay opaque — they're used constantly
inside dense forms and voucher grids, and blur there would hurt legibility
and perceived speed for no benefit.

## Icons

`lucide-react`, default single-stroke, everywhere **except** hero surfaces.
On hero surfaces (dashboard priority cards, empty states), icons use the
duotone treatment: a 16%-opacity fill in the semantic hue plus a solid stroke
in the same hue, applied with the `.icon-duotone` utility and the
`--icon-tone` custom property (see `src/styles.css`). Dense screens keep plain
single-color icons for scan speed.

## AI-ready surfaces

Planned assistive features — a natural-language command bar built on the
existing `⌘K` `CommandPalette`, inline account/GST-rate suggestions on voucher
entry, and anomaly badges on unusual postings — are backend/product work, not
visual-system work. When they land they must reuse what is defined above: the
semantic badge variants for anomaly flags and the existing dialog/confirmation
pattern for anything that would touch the ledger. No AI-suggested value may be
applied silently; the OCR rule of "reviewable drafts, never silent posting"
applies to all of them.
