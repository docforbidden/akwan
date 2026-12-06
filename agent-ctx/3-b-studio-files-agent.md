# 3-b — الورشة: ملفات حقيقية + وكيل أكوان مدمج (Task 3-b report)

## Files changed (only the two allowed)
1. `src/components/studio/workshop/FilesTools.tsx` — upgraded (full rewrite of FilesTools; FilesOverview gets size/badge display only).
2. `src/components/studio/StudioWorkshop.tsx` — 6th tab + AgentDock wiring (+ one pre-existing strict-null fix in `applyTemplate`, same file).

## 1) FilesTools.tsx — real files inside the workshop
- **Real upload**: hidden `<input type="file" multiple={false} accept=".pdf,.docx,.txt,.jpg,.jpeg,.png,.webp,.gif">` + primary button «رفع ملف إلى الورشة». On select: `FormData { file }` → `POST /api/studio/session/${session.id}/files` using the codebase's FormData pattern (raw `fetch` + `x-akwan-uid` header from `localStorage['akwan_uid']`, same as EditProfileDialog/FilesPanel/AgentDock). Files list updates from response `{ files }` via new prop `onUploaded(files)` (parent merges into session). Spinner state «جارٍ الرفع واستخراج النص…»; honest errors via `toast.error` (server `error` field surfaced, plus status fallback). Success toast mentions auto-source when `meta.autoSource` is true. The old metadata-only picker (name+size) was replaced by this; manual-name add and book-attach (JSON path) kept untouched.
- **Gating**: upload/add controls disabled when `!canEdit` (prop is `canEditDoc` = host or canEdit during EDITING) with hint «الرفع متاح أثناء مرحلة التحرير لمن يملك صلاحية التعديل».
- **Actionable cards** for files with real `url`: size (بايت/ك.ب/م.ب), extension/mime badge; «عرض» opens INLINE viewer card (lazy `FileViewerContent` from FloatingFileViewer, dynamic import like RoomWorkspace) at the top of the files tab: header with name + close button, body `flex h-[460px] max-h-[65vh] overflow-hidden` (viewer has internal scroll/search/zoom/copy). Entry = `{ id, url, name, mime: file.mime || guessed-from-extension }`. Viewer auto-closes if the file is removed from the list.
- **«تلخيص بالذكي»**: only for pdf/docx/txt urls with `meta.extracted !== false` (ext or mime check). shadcn DropdownMenu with 4 modes (مختصر/تفصيلي/نقاط رئيسية/تقرير) calling new prop `onSummarize(url, name, mode)`; mode type `SummarizeMode = 'brief' | 'detailed' | 'points' | 'report'` exported from this file.
- **«مصدر مؤتمت في مستند التأليف»** badge when `meta.autoSource === true` (meta parsed defensively via try/catch, `FileMeta` interface; size read from column `size` falling back to `meta.size` for legacy rows).
- Delete flow unchanged; Books (no url) keep their card style. No external pages, no download-first.

## 2) StudioWorkshop.tsx — agent inside the workshop + wiring
- **6th tab**: id `'agent'`, label «وكيل أكوان», Lucide `Sparkles`, appended to the existing tablist (same styling). Local tab union widened: `useState<Tab | 'agent'>('doc')` — `types.ts` (shared `Tab`) untouched.
- **AgentDock mount** (lazy): `const AgentDock = dynamic(() => import('@/components/akwan/AgentDock'), { ssr: false, loading: () => null })` rendered when `tab === 'agent' && session` with `className="h-[560px]"`, `contextLabel={`أكوان الذكي — ${session.title}`}`, `contextSection="studio"`, `scopeType="workshop"`, `scopeId={session.id}`, `bindApi={(api) => { dockApiRef.current = api; setDockBound(true) }}` where `dockApiRef = useRef<AgentDockApi | null>(null)` (type imported from AgentDock). RTL unaffected; existing 5 tabs and stage logic untouched.
- **Summarize wiring**: `onSummarize={summarizeWithAgent}` passed to FilesTools. It stores `{url,name,mode}` in `pendingSummarize` ref + `setTab('agent')`; an effect `[tab, dockBound]` fires `dockApiRef.current.summarizeUrl(...)` as soon as the dock mounts and binds — this deferral makes the FIRST visit work too (dynamic chunk may land after the click), so the answer visibly streams into the conversation. `applyUploadedFiles(files)` merges the upload response into `session`.

## Dependency on parallel agent (AgentDock contract)
Code written against the agreed contract: props `{ contextLabel?, contextSection?, scopeType?, scopeId?, className?, bindApi? }` and `AgentDockApi.summarizeUrl(url, name, mode?: 'brief'|'detailed'|'points'|'report')`. At the time of writing, AgentDock.tsx still has the old props (no scopeType/scopeId) and `mode?: string` — my narrowed mode union is compatible either way; ESLint does not type-check so nothing breaks in the interim. NOTE for whoever lands the AgentDock upgrade: `/api/akwan/threads` currently throws `PrismaClientValidationError` (query uses `scopeId` before the Prisma field exists) — AgentDock catches it, but the schema migration is on the backend side.

## Pre-existing fix (same file, tiny)
`applyTemplate`: `docRef.current.dataset.loaded` after a null-guarded if → TS18047 under strict; wrapped in the guard.

## Verification
- `bun run lint`: clean (no output).
- `bunx tsc --noEmit` filtered on my two files: 0 errors (remaining project error is backend `src/app/api/studio/ai/route.ts` — not in my scope).
- Homepage compiles/returns 200 on the dev server; dev log shows no errors from the studio session/files routes.
