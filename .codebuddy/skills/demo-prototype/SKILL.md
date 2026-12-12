---
name: demo-prototype
description: >-
  Build interactive multi-frame UI prototypes in project `.demo/` directories
  using the A-Code shared Vite + React + Tailwind v4 engine, pass `a-code demo check`,
  and resolve workbench review notes in `.demo/.notes.json`. Load in Main-hybrid(Frontend)
  planning or whenever creating/updating `.demo/` prototypes.
---

# Demo Prototype Skill

Build realistic, inspectable React + Tailwind v4 prototypes inside `<project>/.demo/` without touching the business repository's dependencies or build pipeline.

## 1. Directory Contract (`.demo/`)

Initialize via `a-code demo init [dir] [--mode app|page]` (automatically appends `.demo/` to `.git/info/exclude`):

```
.demo/
├── theme.css          # Tailwind v4 @theme color & font tokens + @fontsource imports
├── meta.json          # { "mode": "app" | "page", "designSystem": false }
├── DESIGN.md          # Optional visual direction record for multi-round consistency
├── .notes.json        # Workbench review notes (source + domPath + 3-line snippet)
├── frames/
│   ├── _layout.tsx    # Optional shared shell (<Outlet />) across all frames
│   ├── index.tsx      # Home route `/`
│   └── <route>.tsx    # Route `/<route>` (use <Link to="/<route>"> from react-router)
├── components/        # Reusable UI pieces shared across frames
└── assets/            # Local images/SVGs served same-origin (no remote image URLs)
```

- Set `"mode": "app"` for software/dashboards/tools and `"mode": "page"` for marketing/editorial landing pages.
- Set `"designSystem": true` **only** when the user explicitly requests a platform system (Apple HIG, Fluent 2, Material 3) so AI-tell probes step aside while layout hard-error probes remain active.

## 2. Shared Engine Preinstalled Stack

Frames compile through A-Code's shared `demo-engine/`. **Never run `npm install` inside `.demo/` and never import heavy UI kits (AntD, MUI, Chakra, Element).**

| Category | Available Out of the Box | Usage Notes |
|---|---|---|
| Core & Routing | `react`, `react-dom`, `react-router` | Use `Link`, `NavLink`, `useLocation`, `Outlet` from `"react-router"`; never `<a href="/...">` or hand-rolled `Link` |
| Charts | `recharts` | Standard data charts; pair with `references/taste/app/charts.md` |
| Offline Icons | `@iconify/tailwind4` sets: `lucide`, `mdi`, `simple-icons`, `tabler` | CSS classes only: `<span className="icon-[lucide--search] size-4" />`; never import icon libraries or hand-write `Icon` components |
| Variable Fonts | `@fontsource-variable/inter`, `@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/newsreader`, `@fontsource-variable/jetbrains-mono` | `@import` at top of `theme.css` AND include the exact ` Variable` suffix in `--font-*` (e.g. `"Inter Variable"`) |

## 3. Three-Step Anti-Blind-Drawing Flow

1. **Direction First**:
   - If `.demo/DESIGN.md` or `.demo/theme.css` already exists, follow it directly and produce a single cohesive prototype.
   - For a greenfield UI, propose a concise **plain-text direction** first (ground lightness + primary hue + font pairing + primary layout anchor) and confirm with the user before writing TSX.
2. **Skeleton Before Detail**:
   - Write `theme.css` tokens first, then `frames/_layout.tsx` (navigation shell, chrome, gutters) and minimal route stubs (`frames/*.tsx`).
   - Verify routing and proportions before populating dense cards, tables, forms, or charts.
3. **Detail & Real Copy**:
   - Fill realistic domain copy in the user's language (no Lorem ipsum, no `Item 1`, no hardcoded `#hex` in `className`, no `h-screen` — always `h-full`).
   - Format JSX normally (never minify onto >600-char lines) so compile-time `data-demo-source` line numbers stay accurate.

## 4. House Rules & On-Demand Taste References

Read `references/quality.md` before handoff. Load specific `references/taste/*` files **only when relevant** to keep context lean:

| Trigger / Concern | Reference File |
|---|---|
| Avoid AI clichés (gradients, resting shadows, icon tiles, fake media, emoji) | `references/taste/anti-patterns.md` |
| Choosing palette, neutral tint, accent restraint, contrast | `references/taste/color.md`, `references/taste/directions.md` |
| Font pairing, scale steps, tracking, line length | `references/taste/typography.md` |
| Whitespace, grouping without box-in-box, surface tone steps | `references/taste/whitespace.md`, `references/taste/texture.md` |
| Authentic UI copy & microcopy | `references/taste/copy.md` |
| App screens vs content-rich apps | `references/taste/app-screens.md`, `references/taste/app-screens-content.md` |
| Navigation shells, sidebars, topbars | `references/taste/app/shell.md`, `references/taste/app/navigation.md` |
| Tables, KPIs, charts, forms, formatted values | `references/taste/app/tables.md`, `references/taste/app/kpis.md`, `references/taste/app/charts.md`, `references/taste/app/forms.md`, `references/taste/app/values.md` |
| Mobile / phone viewport layout (`390×844`) | `references/taste/app/phone.md` |

## 5. Pre-Handoff Gate & Note Resolution

1. **Mandatory static check**: run `a-code demo check` in the project directory and resolve every reported issue until exit code is `0` (checks undefined `bg-*` tokens, uninstalled imports, font imports/suffixes, unknown icon sets, hardcoded `#hex`, `h-screen`, `<a href="/...">`, fake routers, custom `Icon`, and >600-char lines).
2. **Visual review**: launch the companion workbench with `a-code ui` (Demo Workbench tab), inspect both red (static + layout) and amber (AI-tell) probe findings, and capture feedback in `.demo/.notes.json`.
3. **Note resolution loop**: when asked to fix `.demo/.notes.json`:
   - Read all entries with `"status": "open"`.
   - Locate each target using `source` (`file:line`) **anchored by `snippet`** (3-line snapshot prevents line drift across consecutive edits).
   - Apply the fix, update the entry's `"status"` to `"resolved"` (with updated `updatedAt`), and re-run `a-code demo check` to confirm zero static errors.
