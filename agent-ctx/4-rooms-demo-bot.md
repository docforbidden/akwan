# Task 4 — Real Demo/Test Bot Environment (بيئة تجربة بوت أكوان) — Delivery Report

Agent: 4-rooms-demo-bot (Z.ai Code)
Date: 2026-11-30
Scope: client requirement «البوت لعمل حقيقي لا أيقونة خاملة» — isolated monitored sandbox room anyone can join, demo bot replies in empty rooms, joins demo workshops as a member, admin-gated isDemo flag, mic/camera test environment.

## Files created

| File | Purpose |
|---|---|
| `src/lib/akwan/bot-lab.ts` | Server-only bot-lab library: `ensureBotUser()`, `ensureBotLab()`, `ensureDemoBotMemberships()` — all idempotent, real DB rows |
| `src/app/api/rooms/bot-lab/route.ts` | `GET /api/rooms/bot-lab` — any logged-in user; ensures bot user + lab room + bot membership, returns `{roomId, roomKey, title, isDemo:true}` |
| `src/components/rooms/CallDemoBot.tsx` | Local test-participant tile (labeled «بوت تجريبي»): pre-recorded audio playback with captions, mic-reactive round-robin replies, camera check preview, auto-yield |

## Files modified

| File | Change |
|---|---|
| `prisma/schema.prisma` | `SharedRoom.isDemo Boolean @default(false)` + Arabic comment (بيئة تجربة معزولة). `bunx prisma db push` done |
| `src/lib/shared-room.ts` | `SharedRoomCtx.room.isDemo: boolean` in the typed context |
| `src/app/api/rooms/shared/[id]/route.ts` | GET returns `room.isDemo`; PATCH accepts `isDemo` **only from `User.role==='ADMIN'`** (owner attempt → 403 «علامة «بيئة تجربة معزولة» من صلاحيات إدارة المنصة حصراً…»). Admin sending ONLY isDemo may pass without ownership; any other field still owner-only |
| `src/lib/comms-maintenance.ts` | `runMaintenance()` adds try/catch `ensureDemoBotMemberships()`; `MaintenanceResult.demoBotMemberships: number` |
| `src/lib/store.ts` | `floatingCall` + `openFloatingCall` extended with optional `roomIsDemo` (documented passthrough hint) |
| `src/components/floating/FloatingCallWindow.tsx` | Reads `floatingCall.roomIsDemo` → passes `roomIsDemo` prop to `VideoCallRoom` |
| `src/components/rooms/RoomWorkspace.tsx` | `startCall()` passes `roomIsDemo: detail?.room.isDemo === true` (detail GET now includes it) |
| `src/components/rooms/RoomSettingsDialog.tsx` | `RoomDetail.room.isDemo`; admin-only «بيئة تجربة معزولة» Switch in General tab (visible only when `useAkwan user.role==='ADMIN'`); toggling PATCHes `{isDemo}` immediately & separately from the owner save package; honest revert on failure |
| `src/components/rooms/RoomsHub.tsx` | Explore tab gains the «بيئة التجربة» banner (Shield icon + honest isolated-monitored description); `joinSandbox()`: `GET /api/rooms/bot-lab` → real `POST /api/rooms/shared/<id>/join` (OPEN → direct join) → opens RoomWorkspace; busy state + honest error toasts |
| `src/components/rooms/VideoCallRoom.tsx` | isDemo detection + demo-bot lifecycle + empty-room chip (details below). Recording/PTT/watermark/invite/CallTestBot flows untouched |
| `src/lib/i18n/rooms.ts` | 28 new AR/EN keys: `rm.demobot.*` (18), `rm.botlab.*` (7), `rm.rs.demoToggle/demoHint/demoOnToast/demoOffToast` (4) — total new = 28 keys (greeting/reply captions are in-component constants transcribing the real audio) |
| `src/lib/db.ts` | Prisma-client copy package `akwan-prisma-client` refreshed (`cp -r node_modules/.prisma/client node_modules/akwan-prisma-client/`) and global cache key bumped `__akwanPrismaV2→V3` per the file's own documented procedure, so the LIVE dev server picked up `isDemo` without a restart |

## Bot-lab library behavior
- `ensureBotUser()`: find-or-create `bot@akwan.internal` / username `akwan-bot` / «بوت أكوان التجريبي» / headline «بيئة تجريبية مراقَبة من الإدارة — لاختبار الميكروفون والكاميرا» / role RESEARCHER / verified. Idempotent by unique email; self-heals a missing name.
- `ensureBotLab()`: find-or-create the sandbox `SharedRoom` owned by the bot: title «غرفة بوت أكوان — بيئة التجربة», roomType `meeting`, PUBLIC + OPEN + requireApproval=false, audio+video on, files off, `isDemo=true`, category `SANDBOX`; upserts the bot's `MEMBER` (canWrite) row. Returns `{roomId, roomKey: shared-<id>, title, isDemo:true}`.
- `ensureDemoBotMemberships()`: for every `SharedRoom where isDemo=true` ensures the bot MEMBER row (idempotent); returns confirmed count. Wired into the 30s maintenance sweep.

## API shapes (verified live)
- `GET /api/rooms/bot-lab` (no session) → **401** `{"error":"يجب تسجيل الدخول أولاً / Authentication required"}` ✔ (curl-verified)
- `GET /api/rooms/bot-lab` (session) → `200 {"roomId":"…","roomKey":"shared-…","title":"غرفة بوت أكوان — بيئة التجربة","isDemo":true}`; second call returns the same roomId (idempotent)
- `POST /api/rooms/shared/<labId>/join` → `201 {"joined":true,…}` (real join flow)
- `GET /api/rooms/shared/<labId>` → `room.isDemo:true`, memberCount includes the bot MEMBER row
- `PATCH /api/rooms/shared/<id>` body `{isDemo}`:
  - owner (non-admin) → `403` Arabic message (verified)
  - ADMIN → `200` room.isDemo flips (verified on & off)
  - ADMIN changing any non-isDemo field while not owner → `403` «إعدادات الغرفة للمالك حصراً» (verified)
- `POST /api/comms/maintenance` (internal token) → `200 {…, demoBotMemberships:1}` (verified); periodic sweeps clean after client refresh

## Auto-activation / yield rules (VideoCallRoom)
- `isDemoRoom = roomIsDemo prop hint || sharedCtx.isDemo` — the existing one-time `GET /api/rooms/shared/<id>` fetch (shared-<id> keys) now carries isDemo, so no extra request; exam-room calls use the same rule (isDemo → auto; else chip). Existing exam test-bot toggle untouched.
- **Demo rooms**: demo bot auto-activates **4s after join** if no real peers; a peer arriving within the window cancels it; once per call (`demoAutoDoneRef`).
- **Any other room**: after **14s alone**, a non-blocking amber chip near the control bar: «الغرفة فارغة — تجربة مع بوت أكوان؟» with explicit «تشغيل البوت» (never auto-starts) + dismiss (per-call). Chip permanently suppressed once any real peer has joined this call.
- **Yield**: `CallDemoBot` derives `yielded = active && peersCount > 0` — stops audio instantly, shows «انضم مشارك حقيقي — تم إيقاف البوت», auto-deactivates after 3s; manual stop button always available.

## CallDemoBot internals
- Honest local test participant — never fakes signaling peers (documented in code header + fixed UI disclosure line).
- Greeting on activation: `/audio/bot/greeting.wav` via muted-until-play `Audio` (autoplay-policy honest: failure shows a truthful caption instead of pretending).
- Mic reactivity: `AnalyserNode` on the LOCAL stream (CallTestBot metering pattern) with adaptive noise floor; speech >400ms → after the speaker stops (>700ms silence) plays next reply round-robin `reply-1..4.wav` with its Arabic caption under the tile; 2.5s debounce between replies; replies suppressed while the bot itself is speaking.
- Camera check: «إظهار كاميرتي» renders the user's own local video track mirrored labeled «هكذا تظهر كاميرتك للآخرين».
- Styled as a peer tile (same VideoTile structure, amber border + «بوت تجريبي»/TEST BOT badges) rendered as an extra grid child in the participants grid.

## Dev-server live-client note
The running server initially logged `Unknown argument isDemo` (stale in-memory Prisma client). Resolved exactly per `src/lib/db.ts`'s own documented procedure (no server restart): refreshed `node_modules/akwan-prisma-client` from the regenerated `.prisma/client` and bumped the global cache key to `__akwanPrismaV3`. Periodic maintenance sweeps now succeed (`demoBotMemberships:1`, no errors in fresh log tails).

## Verification summary
- `bunx prisma db push` ✔ | `bun run lint` ✔ (0 errors, 0 warnings)
- curl/HTTP acceptance suite: all PASS (401 anon; bot-lab idempotent; real join; isDemo in detail; owner 403 Arabic; admin on/off; admin blocked from owner fields; maintenance `demoBotMemberships:1`)
- Test room created during acceptance was deleted (DB left tidy; lab room + bot account remain, by design)
- `GET /` compiles and serves 200; no compile errors in dev.log tail

## Deviations
- `SANDBOX` is stored as the room category (free-string field per schema; not part of `ROOM_CATEGORIES` — the hub renders unknown categories as raw text, which is the intended honest display for the sandbox).
- Empty-room chip, after any real peer has joined during a call, never reappears even if that peer leaves (stricter reading of «does not appear if a peer joined»).
- Bot audio autoplay rejection (browser policy without any prior user gesture) is surfaced as a truthful caption telling the user to interact first — the bot never pretends to speak.
