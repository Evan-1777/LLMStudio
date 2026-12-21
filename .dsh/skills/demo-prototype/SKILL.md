---
name: demo-prototype
description: >-
  Build interactive multi-frame UI prototypes and Native Vite + React Demo scenes
  with A-Code's dual-mode review workbench, pass `a-code demo verify`, and resolve
  workbench review notes in `.demo/.notes.json`. Load in Main-hybrid(Frontend)
  planning or whenever creating/updating `.demo/` prototypes or Native demo scenes.
---

# Demo Prototype Skill

Deliver realistic, inspectable UI previews through A-Code's dual-mode Demo workbench (**Native** for mature Vite + React repositories; **Sandbox** for non-React, greenfield, or uninstalled repositories).

## 1. Mode Selection Boundary

Initialize via `a-code demo init [dir] [--mode app|page] [--engine auto|native|sandbox]` (automatically appends `.demo/` to `.git/info/exclude`):

| Mode | When Selected (`--engine auto`) | What Lives Where |
|---|---|---|
| **Native** | Mature Vite + React app (`react` + `react-dom` + `vite`, root or `web`/`frontend`/`client`/`app`) with dependencies installed | Real scene routes (`/__demo/*`) and components live in the project's own `src/`; `.demo/` stores **only** `native.json`, `fixtures/*.json`, `meta.json`, and `.notes.json`. **Never copy business source into `.demo/`.** |
| **Sandbox** | Non-React repo, greenfield/empty project, missing `node_modules`, or explicit `--engine sandbox` | Self-contained React + Tailwind v4 frames in `.demo/frames/*.tsx` compiled by A-Code's shared `demo-engine/`. |

## 2. Native Mode Contract (`.demo/native.json`)

A-Code runs the target project's own Vite dev server behind a zero-intrusion loopback proxy (injecting runtime probes, HMR status tracking, API fixture mocks, and write side-effect blocking):

```
.demo/
├── native.json        # Scene routes, API mocks, side-effect boundary, optional appRoot/port/attachUrl
├── meta.json          # { "mode": "app" | "page", "designSystem": false, "engine": "auto" | "native" | "sandbox" }
├── fixtures/*.json    # Deterministic JSON fixtures served by proxy on matched API routes
└── .notes.json        # Workbench review notes (repo-relative source + 3-line snippet + route + domPath)
```

- Declare scenes in `native.json` (`scenes: [{ id, title, route, group?, fixture?, source? }]`, e.g. `route: "/__demo/orders"`).
- Declare deterministic API mocks (`mocks: [{ method?, path, status?, fixture?, body?, whenFixture? }]`).
- Keep `blockSideEffects: true` (default) so undeclared `POST`/`PUT`/`PATCH`/`DELETE` requests under `apiPrefix` (default `"/api"`) are blocked at the proxy boundary (`403`).
- Do not hardcode `server.hmr.port` in `vite.config.*` (breaks loopback proxy HMR tunneling).

## 3. Sandbox Mode Contract (`.demo/frames/`)

```
.demo/
├── theme.css          # Tailwind v4 @theme color & font tokens + @fontsource imports
├── meta.json          # { "mode": "app" | "page", "designSystem": false, "engine": "auto" }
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

### Shared Engine Preinstalled Stack (Sandbox Only)

Frames compile through A-Code's shared `demo-engine/`. **Never run `npm install` inside `.demo/` and never import heavy UI kits (AntD, MUI, Chakra, Element).**

| Category | Available Out of the Box | Usage Notes |
|---|---|---|
| Core & Routing | `react`, `react-dom`, `react-router` | Use `Link`, `NavLink`, `useLocation`, `Outlet` from `"react-router"`; never `<a href="/...">` or hand-rolled `Link` |
| Charts | `recharts` | Standard data charts; pair with `references/taste/app/charts.md` |
| Optional UI components | `@radix-ui/themes` | If used, add `@import "@radix-ui/themes/styles.css";` before custom styles in `theme.css` and wrap the relevant UI in `<Theme>` from the package. |
| Offline icons | `lucide-react` or `@iconify/tailwind4` sets: `lucide`, `mdi`, `simple-icons`, `tabler` | Choose what fits the project, e.g. `import { Search } from "lucide-react"` or `<span className="icon-[lucide--search] size-4" />`. Avoid hand-written `Icon` components. |
| Variable Fonts | `@fontsource-variable/inter`, `@fontsource-variable/plus-jakarta-sans`, `@fontsource-variable/newsreader`, `@fontsource-variable/jetbrains-mono` | `@import` at top of `theme.css` AND include the exact ` Variable` suffix in `--font-*` (e.g. `"Inter Variable"`) |

## 4. Three-Step Anti-Blind-Drawing Flow

1. **Direction First**:
   - Follow existing project design tokens/shell (Native) or `.demo/DESIGN.md` + `.demo/theme.css` (Sandbox).
   - For a greenfield UI, propose a concise **plain-text direction** first (ground lightness + primary hue + font pairing + primary layout anchor) and confirm with the user before writing TSX.
2. **Skeleton Before Detail**:
   - Native: wire `/__demo/*` routes and `.demo/native.json` + fixtures first, verify real shell & HMR.
   - Sandbox: write `theme.css`, `frames/_layout.tsx`, and minimal route stubs before populating dense sections.
3. **Detail & Real Copy**:
   - Fill realistic domain copy in the user's language (no Lorem ipsum, no `Item 1`). In Sandbox, avoid hardcoded `#hex` in `className`, use `h-full` instead of `h-screen`, and keep lines <=600 chars so `data-demo-source` line numbers stay accurate.

## 5. House Rules & On-Demand Taste References

Read `references/quality.md` before handoff. Load specific `references/taste/*` files **only when relevant**:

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

## 6. Pre-Handoff Gate & Note Resolution

1. **Agent gate**: run `a-code demo list` to discover declared pages and fixture keys, then `a-code demo verify` until exit 0. It includes `a-code demo check`, which remains available for static checks alone. No workbench is required for Agent checks.
2. **Visual review**: add `--viewport desktop --viewport mobile --sheet` to verify for a numbered overview. Inspect only relevant PNGs. Run `a-code demo inspect --page orders --viewport mobile`, reuse a verified domPath with `a-code demo shot --page orders --viewport mobile --selector '#orders'`, then repeat verify with the same page and viewport. Use actual IDs from list. For Native, select a named condition with `--fixture empty`. Exit 1 means failed checks or execution, 2 means invalid or unsupported input. Copy wanted images from the temporary directory.
3. **Interaction**: use `a-code demo verify --page orders --steps steps.json` on one controlled local Demo. Example: `[{"op":"click","selector":"#submit"},{"op":"expect","selector":"#result","text":"Saved"}]`. Declare Native mocks for business requests. Disabled protection, external dependencies and unsupported flows require separate controlled E2E per ego-browser. Direct states and screenshots cannot replace real interaction assertions.
4. **User review and note resolution**:
   - Invite the user to review in `a-code ui`, verify live HMR (Native) and capture notes in `.demo/.notes.json`. Read open entries via read-only `a-code demo notes`.
   - Locate targets via `source` (file and line), `snippet`, route, component and domPath.
   - Fix the real component (Native) or frame (Sandbox), verify again and mark confirmed entries resolved through the existing note workflow.
5. **Cleanup after completion**:
   - After acceptance and note resolution (before archiving), run `a-code demo clean [dir]` to remove `.demo/` and its `.git/info/exclude` entry. Unresolved notes or unreadable `.notes.json` block cleanup with exit code 1; pass `--force` only when intentionally discarding them. External CLI cleanup does not stop a running workbench preview—use the workbench uninstall button to stop and clean atomically, or stop the preview first.
   - For Native mode, remove one-off `/__demo/*` routes and temporary preview files added solely for the finished task (then rerun checks/build), while keeping long-lived `import.meta.env.DEV` preview routes. If the next phase starts immediately and still references the current Demo, defer cleanup until all phases finish (matching the `Archive` exception).
