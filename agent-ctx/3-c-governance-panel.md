# Task 3-c — GovernancePanel upgrade (operational governance UI)

## Scope
Only file edited: `src/components/governance/GovernancePanel.tsx`. Backend `/api/admin/governance` untouched (already upgraded by prior task).

## Implemented (all 8 domains + summary/search)
1. **Search bar**: Input «بحث في الأعضاء والغرف…» with Search icon, clear (X) button, ~400ms debounce; refetches GET `/api/admin/governance?q=…` (query kept in a ref so post-action `reload()` keeps the active filter). Result counts line shown while searching (members + public/private rooms counts, only for sections the viewer may see).
2. **Presence section (NEW)**: card «حالة الاتصال وأجهزة الصوت والكاميرا» — replaces the old static mic/camera disclaimer. Renders onlineCount + per-state count chips and per-user badge list (متصل / في محادثة / في مكالمة صوتية / في مكالمة فيديو / غير متصل) joined with the members list for names. Honest note that physical mic/camera state lives in call paths and is never stored; «خدمة الاتصال غير متاحة الآن» when `presence.available === false`; «قسم محجوب لصلاحياتك» when calls.view missing / presence null.
3. **Calls**: per-item «إنهاء المكالمة إدارياً» (PhoneOff) with `window.confirm` → POST `force-end-call`, then refetch. Gated by `hasPerm('calls.manage')` (same isFullAdmin/denied pattern the file already used). Honest banner when `callsReaped > 0`: «أُغلقت N مكالمة معلقة كانت متروكة بسبب انقطاع الخدمة».
4. **Members**: role badge (مدير dark / باحث outline) per row; for full admins a per-row toggle button (ترقية إلى مدير / تعيين كباحث) with confirm → `member-set-role`; disabled for self («حسابك»). Extra column only rendered when `isFullAdmin`.
5. **Rooms (public/private)**: kept metadata-only lists + ACTIVE⇄PAUSED (rooms.manage), now served with server-side `q` filtering; empty state says «لا نتائج مطابقة» while searching.
6. **Workshops**: added teal badge «مرتبطة بمستند تأليف» when `session.docId` exists; counts kept.
7. **Requests**: kept approve/reject (request-decide, now server-side creates membership) + سحب invitation; invitations now show `room.title` («دعوة من X إلى «غرفة»») with عامة/خاصة hint, fallback to old text when `room` absent.
8. **Files**: two sub-lists — «ملفات الغرف» and «مستندات التأليف». Doc files show size (ك.ب/م.ب via `fmtSize`), mime (ltr mono), and محمي badge. Per-item «إزالة» with confirm → `file-remove` (`fileType: 'room'|'doc'`), gated by `hasPerm('files.manage')`; Arabic hint that doc-file removal keeps reference metadata (unlinks without losing reference history). Replaced emoji glyphs with Lucide icons.
9. **Summary cards**: 5 cards from `counts` (أعضاء مسجلون، غرف عامة، ورش تأليف، طلبات معلقة) + المكالمات الجارية (`calls.active`, '—' when section blocked).
10. **Audit**: untouched (renders richer server-side details automatically).

## Helper changes
- `hasPerm(perm) = isFullAdmin || !denied?.includes(perm)` — mirrors the file's existing inline pattern; applied to rooms.manage/calls.manage/files.manage affordances (server remains the authority; 403/409 surface via the existing toast.error path).
- `PRESENCE_META` state→(label, class) map (emerald/teal/amber/rose/stone — no blue/indigo).
- `fmtSize` KB/MB Arabic formatter.
- `PERM_LABELS` += `calls.manage`, `files.manage` (visible in flexible-perms catalog dropdown).

## Gates recap (client affordance / server authority)
- force-end-call → calls.manage (perm) · member-set-role → isFullAdmin + not-self · file-remove → files.manage (perm) · room-set-status → rooms.manage (perm) · request-decide / invitation-revoke → requests.manage (perm, unchanged) · grant/revoke-perm → full admin only (unchanged) · role switch column hidden entirely for non-full-admins.

## Verification
- `bun run lint` → clean (no errors/warnings).
- `tsc --noEmit` → zero errors in GovernancePanel.tsx (two pre-existing type errors remain in the backend route file, out of scope by task rules).
- RTL, responsive grids, tiny-button density, and toast error patterns preserved; no fake success paths added.
