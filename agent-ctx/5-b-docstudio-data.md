# Task 5-b — DocStudio data files (templates / charts / symbols)

## Scope
Create exactly THREE new data files under `src/lib/docstudio/`, importing shared types from `types.ts` (DocType, DocPage, PageBackground, uid, DOC_LIMITS). No other file touched. No 'use client' (pure data/generators). All user-visible text is Arabic RTL.

## Files created (only these three)
1. **`src/lib/docstudio/templates.ts`** (~630 lines)
   - Exports `DocTemplateInfo` (id/name/desc/bg/cover?), `DocTypeInfo`, `DOC_TYPES_INFO` (4 types: notebook «دفتر» ×3 templates lined/grid/dot; magazine «مجلة» ×2; brochure «بروشور» ×2; book «كتاب» ×2), and `buildTemplatePages(type, templateId, pageCount)`.
   - `buildTemplatePages` clamps pageCount into `DOC_LIMITS` (5..1000, NaN-safe), builds starter pages from per-template internal builders (`coverPage`, `tocPage`, `titlePage`, `contentPage`, `emptyPage`, plus helpers `h1/h2/sub/p`), then fills the remainder with `<p><br></p>` empty pages carrying the template bg. Returns exactly `total` pages (starter is sliced if longer than requested).
   - Book templates insert the TOC placeholder page directly after the cover: `<h2>الفهرس</h2><ol id="ds-toc"><li>قائمة الفصول تُولَّد تلقائياً من داخل المستند</li></ol>` (per spec; template desc strings written to match this real order).
   - Starter HTML is real rich Arabic content: centered covers with big h1 + author + decorative gold hr (#d4a24e), «بيانات الدفتر» info table (notebook), magazine 2-column articles (`columns:2`) + example table with `border:1px solid #cbd5e1;padding:6px` inline styling, trifold faces as `table-layout:fixed` 3-column tables (33.3%) and bifold 2-column (50%), book classic = غلاف→فهرس→صفحة عنوان→مقدمة (with blockquote)→فصلان h1/h2→خاتمة; academic = غلاف→فهرس→ملخص+كلمات مفتاحية→فصلان مرقمان (١.١/٢.٣)→قائمة المراجع (APA list incl. `&amp;` escaped). 3–6 sentence real Arabic prose per paragraph.
   - Unknown type/templateId falls back safely to first template of the type (bg default 'plain').

2. **`src/lib/docstudio/charts.ts`** (~190 lines)
   - Exports `ChartSpec { kind: 'bar'|'line'|'pie'; title; labels; values; color }` and `buildChartSvg(spec, width=520, height=320) → { svg, width, height }` (size clamped to min 200×160).
   - Pure string SVG (xmlns + viewBox, font-family inherited on root). `esc()` escapes `& < > " '`; `fmt()` = toLocaleString('en-US') → Western digits.
   - bar: slot/`bw` layout, fill = color at `fill-opacity:0.35` + full-color stroke (lighter variant), value label on top, baseline axis, category labels (font 9px when >6 labels).
   - line: 4 dashed horizontal gridlines + y-axis value labels, solid baseline, `polyline` + white-stroked dots + x labels; safe when n===1 (centered point).
   - pie: proportional path arcs starting at −90° clockwise, `largeArc` flag, white slice strokes, shades via fill-opacity `[1,.8,.6,.45,.3,.2,.12]`; single nonzero slice rendered as `<circle>` (360° arcs degenerate); right-side legend (swatch + label truncated to 16 chars + percentage).
   - Guard: empty values (and pie total ≤ 0) → valid SVG with «لا بيانات».

3. **`src/lib/docstudio/symbols.ts`** (~130 lines)
   - `SYMBOL_GROUPS` with the 4 groups exactly as specified: «رياضيات», «أحرف يونانية», «أسهم», «عام» (kept verbatim from spec, incl. the duplicated Ω / ⇒ entries listed in the task).
   - `IconDef { name; svg }` + `ICON_SET`: 22 defs (all 22 names enumerated in the task — check, star, heart, bell, calendar, clock, mail, phone, camera, flag, bookmark, thumb-up, lightbulb, lock, key, cloud, sun, moon, arrow-right, arrow-left, quote, medal) built from a `[name, body]` table + `icon()` wrapper: 24×24 viewBox, `fill="none" stroke="currentColor" stroke-width="2"` round caps. (Task said "20" but enumerated 22 names; the explicit name list won.)
   - `EQUATION_TEMPLATES` (7, wrapped in `<span dir="ltr" style="white-space:nowrap">`): مربع (binomial identity), جذر (quadratic discriminant with overline span), كسر (a⁄b fractions via `<sup>`/`<sub>` + U+2044), مجموع (Basel: ∑<sub>n=1</sub><sup>∞</sup> 1/n² = π²/6), تكامل (FTC ∫<sub>a</sub><sup>b</sup> f(x)dx = F(b) − F(a)), نسبة (a:b = c:d), متباينة (|x−a| &lt; δ).

## Verification
- `bunx eslint src/lib/docstudio/templates.ts charts.ts symbols.ts` → exit 0, zero output (clean).
- `bunx tsc --noEmit` filtered for `docstudio/(templates|charts|symbols)` → zero hits (whole-project errors, if any, are other agents' files).
- Ad-hoc bun smoke test (deleted after run): 61/61 assertions passed — all 9 type/template combos build exactly N pages with `uid('pg')` ids and `<p><br></p>` fillers; clamping to min 5 / max 1000; book TOC after cover; magazine table; trifold 33.3% / bifold 50% columns; notebook bg propagation (grid/dot); bar/line/pie structure checks (polyline+dots+grid, 3 pie slices + pct legend, single-slice circle); «لا بيانات» guards for bar/line/pie; `&lt;` escaping of labels; symbol group names/order; all 22 icon names with unified wrapper; 7 equations.

## Handoff notes
- `id="ds-toc"` in the book TOC page is the hook for the automatic TOC generator to replace the `<ol>` contents from inside the document.
- Colors used: slate neutrals (#1e293b/#64748b/#cbd5e1/#e2e8f0/#f8fafc/#94a3b8) + gold accent #d4a24e (AKWAN brand) + #b45309 for h3-level section heads — no indigo/blue.
- `buildTemplatePages` guarantees `pages.length === clamp(pageCount)`; if a book template's 7 starter pages exceed a requested 5, starter is sliced (caller can re-add pages later).
- ICON_SET count is 22 (not 20) because the task enumerated 22 names — see symbols.ts; SYMBOL_GROUPS contains the two verbatim duplicate entries (Ω, ⇒) exactly as written in the task spec.
