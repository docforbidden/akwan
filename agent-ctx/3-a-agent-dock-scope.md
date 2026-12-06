# Task 3-a — AgentDock Scope Upgrade, Summary UX, Dead Code & i18n Cleanup

## Files changed
1. `src/components/akwan/AkwanAI.tsx` — DELETED (dead code, imported nowhere; `akwan-new` focus-action consumed only inside it; verified via grep that no references to `AkwanAI` / `akwan-new` remain anywhere in `src/`).
2. `src/lib/settings.ts` — i18n cleanup + new dock keys (see counts below).
3. `src/components/akwan/AgentDock.tsx` — per-space scoping + summary UX (see contract below).
4. `src/components/rooms/RoomWorkspace.tsx` — passes `scopeType="room"` / `scopeId={roomId}`; file-card «تلخيص بالذكي» button is now a shadcn DropdownMenu with 4 modes (brief/detailed/points/report) calling `summarizeUrl(url, title, mode)`; pdf/docx/txt gate unchanged.
5. `src/components/rooms/MeetingsRoom.tsx` — collapsible «أكوان الذكي» section embedded in each meeting card (the card is the detail view; no separate detail component in this file), lazy `dynamic(() => import('@/components/akwan/AgentDock'), { ssr-less loading: () => null })`, default OFF (`agentFor: string | null`, one open at a time), gated by the file's existing checks `isHost || me` (host or listed participant). Props: `scopeType="meeting"`, `scopeId={m.id}`, `contextLabel={`${t('dock.title')} — ${m.title}`}` (= «أكوان الذكي — <عنوان الاجتماع>»), `contextSection="rooms"`.
6. `src/components/akwan/Sidebar.tsx` — admin GROUPS entry (`id: 'admin'`, «الحكامة والإدارة») filtered out unless `user?.role === 'ADMIN'` (null-safe for guests/users without role info).

## AgentDock props / Api contract (implemented)
```ts
export type DockScopeType = 'room' | 'workshop' | 'doc' | 'meeting'

export default function AgentDock({ contextLabel?, contextSection?, scopeType?: DockScopeType, scopeId?, className?, bindApi? })

export interface AgentDockApi {
  summarizeUrl: (url: string, name: string, mode?: 'brief' | 'detailed' | 'points' | 'report') => Promise<void>
}
```
Behavior:
- Thread list: with scopeType+scopeId → `GET /api/akwan/threads?scopeType=...&scopeId=...` (encodeURIComponent); otherwise global. Same scoped query used for refresh after chat/summarize.
- Every chat POST (normal send + follow-ups) sends `context: { section: contextSection ?? 'rooms', ...(scopeType && scopeId ? { scopeType, scopeId } : {}), ...(contextLabel ? { label: contextLabel } : {}) }`.
- `summarizeUrl` → JSON POST `/api/akwan/summarize` `{ url, name, mode, context: contextLabel, threadId: <current if any> }`; reflects user request line + assistant summary locally, syncs threadId if the response carries one, refreshes scoped threads, shows mode used in the summary badge (`dock.skillSummary: file · modeLabel`). File-upload path also forwards `threadId` (form field) so summaries persist into the open thread.
- Summary UX for assistant messages with `skill === 'summarize'`: prominent «نسخ مباشر» full-width button (ClipboardCopy icon; Check + «تم النسخ» for ~1.5s after real clipboard success via `copyTextToClipboard` from `src/lib/client/clipboard.ts`) + follow-up chips «بسّط» / «نقاط رئيسية» / «تقرير» / «أعد الطلب» sending real chat messages via `/api/akwan/chat` with skill `summarize|summarize|report|summarize` and the spec messages; chips disabled while `busy`.
- Header context badge polished into a pill (`ضمن: <label>`); skill chips / welcome / image attach / redo-modes behavior untouched.

## settings.ts — ak.* keys deleted vs kept
- Defined before cleanup: 44 `ak.*` keys. Usage audit: 55 usages lived only in the deleted AkwanAI.tsx; exactly ONE key used elsewhere — `ak.retry` in `src/components/market/AkwanReader.tsx:326`. No dynamic key construction (`t(\`ak.${...}\`)`) anywhere.
- DELETED: 43 orphaned keys (`ak.threads`, `ak.noThreads`, `ak.attachBig`, `ak.openThreads`, `ak.closeThreads`, `ak.deleteThread`, `ak.confirmDelete`, `ak.empty`, `ak.ph`, `ak.send`, `ak.stop`, `ak.thinking`, `ak.errChat`, `ak.stopped`, `ak.attach`, `ak.removeAttach`, `ak.auto`, `ak.skills`, `ak.skillsHint`, `ak.sources`, `ak.openSrc`, `ak.genImage`, `ak.download`, `ak.welcomePh`, `ak.lastProject`, `ak.lastChat`, `ak.resumeChat`, `ak.chatAboutProject`, `ak.unread`, `ak.skillOn`, `ak.cat.lang/math/search/academic/vision/writing/editing/design/publish/companion`, `ak.needImage`, `ak.you`, `ak.akwan`).
- KEPT: 1 (`ak.retry`).
- ADDED: 11 new `dock.*` keys for the summary UX: `dock.copyDirect`, `dock.copiedOk`, `dock.chipSimplify`, `dock.chipPoints`, `dock.chipReport`, `dock.chipRedo`, `dock.fuSimplifyMsg`, `dock.fuPointsMsg`, `dock.fuReportMsg`, `dock.fuRedoMsg` (10) — all bilingual [ar, en] per project convention.

## Backend
Untouched (as instructed). Consumed: chat `context.scopeType/scopeId/label`, threads `?scopeType=&scopeId=`, summarize JSON `threadId` persistence (roles user+assistant with `skill='summarize'`).

## Verification
- `bun run lint` — PASS (no output/errors).
- `bunx tsc --noEmit` — no errors in any of the five touched files (remaining project errors pre-exist in unrelated files/areas: api routes, exams, comms, scripts, mini-services).
- dev.log — hot reload «✓ Compiled in 500ms», traffic 200s, no compile errors.
