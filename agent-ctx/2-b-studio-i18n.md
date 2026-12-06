# Task 2-b — Studio Dashboard i18n (bilingual Arabic/English)

## Scope
Extend the existing translation system (`src/lib/settings.ts`: `tr(lang, key)`, `TKey`, `useSettings`) to the STUDIO DASHBOARD component, which had hardcoded Arabic UI strings.

## Files modified (only these two)
1. `src/lib/i18n/studio.ts` — filled `STUDIO_STR` with **124 keys**, all prefixed `sd.`, values are `[ar, en]` tuples. Arabic values are verbatim copies of the original strings; English values are natural professional translations. Reused the existing core key `common.cancel` for the «إلغاء» button instead of duplicating it.
2. `src/components/studio/StudioDashboard.tsx` — wired all subcomponents (`CoverThumb`, `ProjectCard`, `NewBookDialog`, `AlertsPanel`, `LoginPrompt`, main `StudioDashboard`) with:
   - `const lang = useSettings((s) => s.lang)` + `const t = (k: TKey) => tr(lang, k)` (reactive contexts)
   - `tr(useSettings.getState().lang, 'sd.x')` for non-reactive/async contexts (FileReader callbacks, `submit`, `markAll`, `createWorkshop`, `fetchDashboard` toasts and error fallbacks).
   - Dynamic-value strings split around values (e.g. `{formatNum(...)} {t('sd.words')}`, `${t('sd.revenue')} ${formatMoney(...)}`, `${t('sd.completionAria')} ${formatNum(...)}${t('sd.percent')}`).
   - All classNames, logic, event handlers, RTL attributes and `dir="ltr"` chart container unchanged.

## Intentionally NOT translated (with reasons)
- `error.includes('تسجيل الدخول')` (x5 in error-alert block) — logic matching backend API error text, not UI copy.
- `project.currency || 'ر.س'` — currency data default passed to `formatMoney`, treated as API/data value.
- `<SelectItem value="en">English</SelectItem>` — already English.
- `<span className="gold-text">AKWAN PUBLISHING STUDIO</span>` — Latin brand wordmark kept verbatim.
- `statusLabel(project.status)`, status enum comparisons (`PUBLISHED`/`SIGNING`/`VOTING`/`PREVIEW`), API titles/names — backend data (per spec).
- `formatNum` / `monthLabel` / `formatMoney` — numeric/date formatting with `ar-SA-u-nu-latn` locales left untouched.
- All Arabic developer comments — not user-visible.
- Emojis inside two existing Arabic strings (`🌿` in sd.noAlerts, `🌱` in sd.noSalesData) kept verbatim because the Arabic value must be the exact existing string.

## Verification
- `bun run lint` → exit 0, zero warnings/errors (whole repo, incl. my files).
- `bunx tsc --noEmit` → no errors in my two files (remaining errors are in other agents' files: HomeHub.tsx ed.* usage, VideoCallRoom.tsx, scripts/, examples/, seed.ts — ignored per task instructions).
- Dictionary key count 124, no duplicate keys; every `t('sd.*')` used in the component exists in `STUDIO_STR` (type-checked via `TKey`).
- Grep for Arabic characters in the component confirms only comments, the backend-error logic literal, and the currency default remain.

## Handoff notes
- `sd.revenue` (bare «إيراد») vs `sd.revenueColon` («إيراد:») vs `sd.revenueTooltip` («الإيراد») are three distinct verbatim variants — do not merge them.
- `sd.unread` is reused for both the "N غير مقروء" counter suffix and the unread-dot aria-label (identical Arabic source string).
- `sd.directionLabel` is reused for both the visible label and the select aria-label (identical Arabic source string).
