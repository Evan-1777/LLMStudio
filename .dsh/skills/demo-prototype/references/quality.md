# Quality Bar

Read before declaring a frame done. Applies to every product type.

- **Spacing** on one consistent scale (Tailwind's 4px steps). No arbitrary `mt-[13px]`.
- **Type**: at most 4 sizes per frame, with a clear weight/size gap between levels. If two levels look similar, merge them.
- **Color**: theme tokens only, one accent used sparingly, neutrals tinted toward the anchor hue. Check text/background contrast — light gray on white is the second most common failure. See `references/taste/color.md`.
- **Corners, borders, shadows** consistent across the whole prototype.
- **Real content**: plausible names, prices, dates, copy — never Lorem ipsum or `Item 1 / Item 2`. Write copy in the language the user is writing in.
- **States**: cover hover/disabled for interactive controls, and design empty and loading states when applicable. Where a state is reachable by clicking, make it real rather than drawing a duplicate frame.
- **Icons must match meaning** — never pick a random glyph to fill space.

## Visual & Workbench Probe Checklist

Run `a-code demo verify` for static and runtime checks. Use `a-code demo inspect --page <id>` and targeted `shot` images to investigate findings. Users can review the live preview and probe drawer in `a-code ui`. These rendering defects look fine in source code and only surface in rendered DOM:

**1. Misalignment**

- Items in a row/column that should share an edge but do not: labels and values in a list, card titles, form labels, icon+text pairs whose baselines differ.
- Cards in the same row with uneven heights or inconsistent gutters. Pick one frame gutter (`p-6` or `p-8`) and hold it everywhere.
- A sidebar/nav that does not align with the content it labels.

**2. Unintended text wrapping**

- Buttons, tabs, table headers, badges, nav items and stat labels wrapping onto two lines.
- CJK copy is wider than English: a container sized for "Save" will wrap "保存草稿".
- Fixes, in order: shorten copy, widen container, or add `whitespace-nowrap` plus `truncate` where clipping is acceptable. Do not shrink font size to hide a layout bug.
- Text that should wrap must not overflow or get clipped mid-character inside `overflow-hidden`.

**3. Classes that resolve to nothing**

Tailwind emits no CSS for unresolved classes, leaving elements silently unstyled:

- **Undefined theme token**: `bg-brand` without `--color-brand` in `.demo/theme.css` `@theme` leaves the background transparent.
- **Blank icon**: an `icon-[<set>--<name>]` using an unknown set or misspelled glyph renders empty space. Available offline sets: `lucide`, `mdi`, `simple-icons`, `tabler`.
- **Invisible or mis-sized icon**: icons are masks tinted by `currentColor`, so always pair with an explicit foreground color and size class (`size-4`, `size-5`).

**4. Clipping, contrast & frame height**

- Verify no unintended clipping (`text-clipped` probe), adequate contrast, and `h-full` (never `h-screen`) so the frame fills the workbench viewport cleanly.
- No broken image boxes, empty lists where data is expected, or unstyled controls.

**5. Generated-UI tells (`tell-*` probes)**

Unless `meta.json` enables `"designSystem": true`, the workbench runtime probe measures gradients, resting shadows, decorative glass, tiny tracked uppercase labels, small text, out-of-code monospace, excessive font count, multi-line display headlines, tinted icon tiles, gradient+icon fake media, and emoji. Clear these alongside hard errors; see `references/taste/anti-patterns.md` for fixes:

- Neutral scaffold colors left unchanged or default indigo-on-slate clichés.
- Purple/blue gradient surfaces, gradient text, blurred blobs, decorative glass.
- Card-in-card nesting, side-stripe cards, colored glow shadows, or borders doing what whitespace should do (`references/taste/whitespace.md`).
- Three equal icon-over-title cards or four identical KPI tiles with fake sparklines.
- Everything centered on one axis with uniform gaps.
- Emoji standing in for icons; mixing multiple icon sets.
- Eyebrow labels above every section.
- Unrequested marketing proof numbers; Jane Doe, 张三, Acme, Lorem ipsum.
- Accent covering a large fraction of the frame instead of a restrained focal point.

## Why Remote Image URLs Are Banned

Remote image URLs fail offline, break under strict CORS headers, and introduce network latency during live preview and review. Store real local assets in `.demo/assets/` and reference them locally so the shared engine serves them same-origin.

## When a Frame Fails to Build

The workbench renders an inline build-error banner at the top of the stage when a frame, `_layout.tsx`, or `components/` file fails to compile. Fix the reported syntax or import line directly instead of rewriting the whole file, then re-run `a-code demo verify`.
