# Task 2-c — Book Editor i18n wiring (editor section dictionaries)

Agent: editor-i18n agent
Scope: extend the bilingual (ar/en) translation system to the Book Editor section.

## Files modified (only these three)
1. `src/lib/i18n/editor.ts` — filled `EDITOR_STR` with 288 keys (prefix `ed.`), tuples `[ar, en]`, Arabic values verbatim from the original code.
2. `src/components/editor/BookEditor.tsx` — wired every user-visible Arabic string (JSX text, buttons, badges, dialogs, sheet, toasts, placeholders, aria-labels, tooltips, empty states) to `t('ed.x')`; async/toast contexts use `tr(useSettings.getState().lang, 'ed.x')`. `PANEL_TABS` labels became `labelKey: TKey` (rendered via `t(tab.labelKey)`; map params renamed `t` → `tab` to avoid shadowing the helper).
3. `src/components/editor/AiAssistant.tsx` — same wiring. `ACTION_GROUPS`/`ActionDef` switched from `label`/`desc` strings to `labelKey`/`descKey: TKey`; `ACTION_LABEL` is now `Record<AiAction, TKey>`. `objToLine` (module-level) uses the `useSettings.getState()` pattern. `useMemo` for `normalizeProposal` gained `lang` in its deps so generated list lines re-translate on language switch (only i18n-related change to logic).

## Key decisions
- Reused core keys where identical: `common.cancel` for all «إلغاء» occurrences.
- Strings with embedded dynamic values were split around the values (e.g. `ed.exportReady` + `${format} (${size})`, `ed.planConfirmPre` + n + `ed.planConfirmPost`, `ed.restoreDescPre/Chapter/Whole/Post`, `ed.deleteChapterPre/Post`).
- `ed.questionMark: ['؟','?']` used to keep the restore-version dialog title punctuation language-correct.
- Default editor-generated chapter titles «المقدمة»/«الخاتمة» (`ed.introChapter`/`ed.conclusionChapter`) and editor-inserted table/footnote placeholder labels were translated because they are static UI-generated strings (not user-authored data).

## Verification
- `bun run lint` → exit 0 (whole project clean).
- `bunx tsc --noEmit` → no errors in the three files (remaining errors are in other agents' / pre-existing files: examples, mini-services, scripts, src/app/api/users/session, akwan/HomeHub, rooms/VideoCallRoom, lib/seed).
- Cross-check script: every `ed.*` key used in components exists in the dictionary; no duplicate keys; `ed.autosaveNote` was caught missing and added.
- dev.log shows clean compile.

## Left untranslated (out of scope / other files)
- `statusLabel()` and `formatDate()` from `src/lib/client/api.ts` (status/role/date labels live in another file, not in my scope).
- Arabic comma `join('، ')` separators kept as-is (data joining/formatting, not a translatable string).
