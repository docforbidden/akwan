# Task 2-a — Backend of Akwan AI (أكوان الذكي)

Agent: 2-a (backend) — completed. All work under /home/z/my-project.

## Files created / modified (exactly the owned set)

Created:
- src/lib/akwan/zai.ts — shared cached z-ai-web-dev-sdk client (getZai), callAi (thinking disabled, EMPTY_AI_RESPONSE guard), callVision (text+image_url content, optional system), runSearch (web_search via functions.invoke, null on failure), runImageGen (returns data:image/png;base64 URL or null), SearchHit interface, ImageGenSize type.
- src/lib/akwan/skills.ts — full 30-skill catalog (10 cats × CATS labels bilingual), SkillSpec/SkillTool/SkillCat types, SKILL_MAP lookup. Instructions copied verbatim per spec.
- src/lib/akwan/engine.ts — AkwanCtx, buildSystem (identity + capabilities + 8 rules + section/project/prefs blocks), detectSkill (image→ocr/chart/desc, math triggers, 22-entry keyword map first-match, cover_image vs cover_text split, default chat), extractMath (Arabic-Indic digits, ٫×÷٪−√π normalization, trigger-word strip, Arabic words removal), tryMath (charset sanitize, 300 cap, digit required, safety reject [;]|import|require|function|constructor|process|global, '=' → both sides evaluated with math.format precision 10), buildHistory (last 12, slice 1200), loadPrefs (pref:* take 12), bumpSkill (skill:<id> counter upsert), logRun (AkwanSkillRun create, non-fatal). Engine also re-exports the zai helpers as the single import point for routes.
- src/app/api/akwan/chat/route.ts — POST: requireUser; validation (message ≤4000, image data:image/ ≤5MB → 413, skill in SKILL_MAP → 400); thread find-or-create (new thread: title from message.slice(0,48), optional projectId verified as owner's PublishingProject); persists user message; skill = explicit || detectSkill; ctx (name/section/prefs/project via thread.projectId); history = all thread messages except the just-inserted one → buildHistory; executes by tool: math (tryMath block appended, trusted-engine instruction), search/literature (runSearch(query,6), sources block or explicit unavailable note, sources returned), vision (400 without image, callVision with label+instruction+message), imagegen (runImageGen with spec.size, 502 on null, fixed reply, genImage, no LLM), llm default; persists assistant message with skill/sources JSON/genImage; thread updatedAt bumped; bumpSkill + logRun ok; response {threadId, threadTitle, reply, skill, sources?, image, ms}; catch maps EMPTY_AI_RESPONSE / AI_CALL_FAILED / VISION_CALL_FAILED → 502 «لم يعد أكوان أي رد» and best-effort logs error runs.
- src/app/api/akwan/welcome/route.ts — GET: parallel lastThread/lastProject/unreadNotifs; LLM greeting from facts (name, last project title+status, unread count) with 4-template Arabic random fallback; fixed 4 suggestions; response {greeting, suggestions, lastThread, lastProject, unreadNotifs}.
- src/app/api/akwan/skills/route.ts — GET: skills (id,cat,label,desc,needsImage), cats, engines (all connected), stats {runs, runsToday} from AkwanSkillRun.
- src/app/api/akwan/memory/route.ts — GET prefs (pref:* take 15, mapped {key,value,updatedAt}); POST {key,value}: key slug /^[a-z0-9:-]{2,32}$/ stored as pref:key, value slice 200, upsert, cap 15 with oldest deletion.
- src/app/api/akwan/threads/route.ts — GET last 50 threads + preview (last message slice 80); POST create with optional verified projectId.
- src/app/api/akwan/threads/[id]/route.ts — GET (thread + 200 messages asc, sources JSON-parsed safely), PATCH (title slice 48), DELETE (cascade); Next 16 signature `params: Promise<{id}>` awaited; ownership via findFirst(id,userId) → 404 «المحادثة غير موجودة».

Modified:
- package.json — added mathjs@15.3.0 (bun add mathjs only).
- prisma/schema.prisma — appended section «AKWAN AI — العقل الذكي للمنصة» with models AkwanThread (index userId+updatedAt), AkwanMessage (index threadId+createdAt), AkwanSkillRun (index userId+createdAt); added User relations akwanThreads/akwanRuns next to agentMemories. Did NOT touch any other file (settings.ts/store.ts/page.tsx/components untouched).

DB: `bun run db:push` OK (SQLite custom.db, 153ms, no data loss flagged) + `bun run db:generate` OK (Prisma Client v6.19.2).

## E2E verification (all curl, login author@akwan.sa / akwan1234 via /api/auth/login — note: NOT /api/users/login, that path doesn't exist)

- GET /api/akwan/skills without cookie → 401 (route exists, auth gate works).
- GET /api/akwan/welcome without cookie → 401 JSON.
- Login → user د. سلمى العبدالله.
- GET welcome (auth) → live LLM greeting «مرحباً د. سلمى! يبدو أن لديك تنبيهات جديدة في منصة أكوان.» + 4 suggestions + lastProject {رحلة الفجر إلى سبأ, DRAFT, 23%} + unreadNotifs.
- POST chat {"message":"احسب (1247 × 36) ÷ 4"} → skill=math, reply «النتيجة: 11223», threadId, ms 604. Engine detail: (1247 * 36) / 4 = 11223 — correct.
- POST chat same threadId {"message":"اذكر ما طلبت مني قبل قليل"} → skill=chat, reply references the calculation — context persistence proven.
- GET threads → list with preview of last assistant message.
- GET threads/[id] → messages incl. roles/skill fields; PATCH title → «حساب تجريبي».
- GET skills (auth) → full 30-skill catalog + cats + engines + stats.
- Memory: POST {key:style,value:...} → {ok:true}; GET → pref:style row.
- Guards: unknown skill → 400 «مهارة غير معروفة»; image_ocr without image → 400 «أرفق صورة أولاً لتشغيل مهارات الصور»; foreign/nonexistent thread → 404 «المحادثة غير موجودة».
- dev.log clean at tail: AkwanThread/AkwanMessage/AkwanSkillRun inserts visible, no runtime errors.

## Lint / types
- `bun run lint` → clean (no errors, no warnings).
- `bunx tsc --noEmit` → zero errors in akwan/* files and akwan routes (fixed one SDK typing quirk in zai.ts callVision with a defensive cast — note src/app/api/studio/ai/route.ts has the same pre-existing SDK type complaint; NOT my file, left untouched).
- Pre-existing tsc errors elsewhere (Market.tsx, MiniJourney.tsx, StudioWorkshop.tsx, studio/ai) belong to other agents' files; untouched.

## Deviations / notes for next agents
1. Login route is /api/auth/login (not /api/users/login).
2. engine.ts re-exports getZai/callAi/callVision/runSearch/runImageGen + SearchHit from './zai' so routes import the brain from one module (spec asked engine.ts to import them; re-export keeps them wired without unused-import lint).
3. detectSkill math trigger: «حل» uses negative lookahead «حل(?!ل)» so the analysis verb «حلل...» routes to analyze instead of math; all other spec triggers unchanged. Documented here — everything else spec-exact.
4. extractMath maps «√16» → «sqrt(16)» (spec said √→sqrt; bare sqrt16 is unparseable by mathjs, the parenthesized form honors the intent and actually evaluates).
5. Sandbox note: the supervisor kills any process started inside a tool-call window (even setsid-detached). The full E2E suite above ran in ONE session with the dev server up (verified working end-to-end). If port 3000 is down later, the system auto `bun run dev` (or `.zscripts/dev.sh`) restores it; nothing in the code needs a rebuild.
6. Test data left intentionally small: one thread «حساب تجريبي» on author account + one pref (pref:style) — realistic demo state for the frontend agent's manual checks.
7. Runtime contract for frontend (task 2-b): all responses/uses match the shapes in this file; chat body: {threadId?, message, skill?, image?, context?:{section?}, projectId?}; response: {threadId, threadTitle, reply, skill, sources?, image, ms}.
