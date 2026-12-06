# Task 2-a — Market section i18n (agent: market-i18n)

## Summary
Extended the bilingual (ar/en) translation system to the AKWAN Market section. Filled the
empty stub `src/lib/i18n/market.ts` with the full `MARKET_STR` dictionary and wired the
three market components to `useSettings`/`tr` following the established pattern from
`Header.tsx` (`const lang = useSettings((s) => s.lang); const t = (k: TKey) => tr(lang, k)`,
and `tr(useSettings.getState().lang, '...')` inside async callbacks/toasts).

## Modified files
1. `src/lib/i18n/market.ts` — 179 keys added, all prefixed `mk.`, values are `[ar, en]` tuples
   (Arabic = exact original string verbatim, English = concise professional translation).
2. `src/components/market/Market.tsx` — listing grid (search/sort/filters/cards/empty/error),
   BookDetailView (buy box, license, reader, preview, purchase dialog), ReviewsSection,
   plus module-level `Stars` and `BookCover` helpers and the `SORTS` constant
   (restructured `label` → `labelKey: TKey`, rendered via `t(s.labelKey)` — no logic change).
3. `src/components/market/BestSellers.tsx` — card title/description (incl. live totals suffix),
   books/authors tabs, badges units, empty states, refresh hint, load-failure toast.
4. `src/components/market/MyLibrary.tsx` — library header, purchases tab (incl. LoginGuard
   title/message props), devices/downloads tab, GrantCard (slots, devices table, temp links),
   `CoverThumb`, and module-level `resolveDeviceName` (window.prompt strings via
   `tr(useSettings.getState().lang, ...)`).

## Reuse / notes for other agents
- Reused existing CORE key `sr.atAkwan` (['باحث في أكوان', 'Researcher at AKWAN']) in
  BestSellers for the author-headline fallback instead of duplicating it under `mk.`.
- Keys with the same Arabic source but context-different English exist as separate keys:
  `mk.device` (table fallback, 'Device') vs `mk.deviceUnit` (count suffix, 'devices');
  `mk.details` (button, 'View details') vs `mk.detailsOf` (aria prefix, 'Details of');
  `mk.of` (['من','of'], for "X of Y") vs `mk.from` (['من','from'], for "from N ratings").
- Multi-part strings use prefix/suffix keys so both languages read naturally, e.g.
  `mk.findInMarketPre`/`mk.findInMarketMid` («...» in ar, “...” in en),
  `mk.linkPre`/`mk.linkMid`, `mk.previewLimitedTo`/`mk.previewPagesSuffix`,
  `mk.deviceRegisteredSlots`/`mk.slotsRemain`.
- Renamed only two local identifiers to free the name `t`: the TOC map callback param
  `(t)` → `(row)` in Market.tsx. No logic/className/RTL changes anywhere.

## Intentionally left untranslated
- Comments (Arabic dev comments untouched).
- Backend data: book titles/authors/categories, `license.nameAr/descriptionAr/termsAr`,
  `statusLabel(status)` enum labels (api.ts), EPUB/DOCX select options, `formatDate`
  output, `b.wordCount.toLocaleString('ar-SA')`.
- Currency/unit label `'ر.س'` in `formatMoney(p.book?.price, p.book?.currency || 'ر.س')`
  (MyLibrary) — it is the formatMoney default currency token from api.ts, data-side.
- The Latin brand flourishes `— AKWAN MARKET` / `— MY LIBRARY` in the two h1 gold spans —
  brand labels kept as-is in both languages (same rule as the standalone أكوان logo word).
- Avatar fallback initials translated as keys: `mk.authorInitial` (م→A), `mk.readerInitial` (ق→R).

## Verification
- `bun run lint` → clean (no output, exit 0).
- `bunx tsc --noEmit` → zero errors in market.ts / Market.tsx / BestSellers.tsx / MyLibrary.tsx
  / settings.ts. Remaining tsc errors are pre-existing/other agents' files (examples/,
  mini-services/, scripts/, HomeHub.tsx, BookEditor.tsx, VideoCallRoom.tsx, seed.ts,
  api/users/session/route.ts) — ignored per task scope.
