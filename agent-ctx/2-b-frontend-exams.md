# Task 2-b — Exams Frontend: Builder sections/MATCH/ORDER/images/autosave/preview, Taker header/new types/required/gating, Grading additions, Results sheet

Agent: 2-b (frontend, exams wave) — completed. Read `agent-ctx/2-a-backend-exams.md` (backend contract) and coded against its exact API shapes; verified with `bunx tsc --noEmit` (0 errors in owned files) and `bun run lint` (clean).

## Files changed (exactly the owned set — nothing else touched)

1. **src/lib/i18n/exams.ts** — added **90 new AR/EN keys** following the existing `'key': ['عربي','English']` tuple pattern, prefixed to avoid collisions:
   - `ex.sect.*` (12) — sections add/title/instructions/none/delete/move/max.
   - `ex.setup.qMatch/qOrder/matchLefts/matchRights/matchPair/matchHint/orderItems/orderHint/itemAdd/itemPh/itemRemove` (12) — new question types.
   - `ex.setup.optionImage/qImage/qImageAdd/qImageRemove/imgTooLarge/imgUploadFail` (6) — images.
   - `ex.setup.qRequired/qRequiredHint/qDuplicate/qMoveUp/qMoveDown/qMore` (6) — per-question tools.
   - `ex.setup.shuffleQuestions/shuffleOptions/shuffleHint` (3).
   - `ex.setup.autosaveSaving/autosaveSaved/autosaveError/autosaveRetry/autosaveNote` (5) — honest autosave states.
   - `ex.preview.tab/editTab/badge/note` (4) — student preview.
   - `ex.take.examDate/teacher/subject/studentInfo/name/age/gradeLevel/profileNote/profileSaved/profileSaveFail/privacyNote/progress/requiredMark/missingRequired/matchSelect/orderMoveUp/orderMoveDown/qImageAlt` (18) — taker header/progress/required/new controls.
   - `ex.result.underReviewShort/approvedOn/finalDoc/reApprove/teacherStamp/teacherSignature/teacherNotes` (7) + `ex.sheet.title/loading/fail/print/downloadPdf/pdfDone` (6) — result gating + sheet.
   - `ex.grade.matchPairs/correctPairs/orderSeq/correctSeq/resultDoc/studentMeta` (6) — grading displays.
   - `ex.profile.age/gradeLevel/schoolName/extraTitle/extraNote` (5) — EditProfileDialog fields (exams.ts is this agent's only i18n file).

2. **src/components/exams/ExamBuilder.tsx** (rewritten on top of the previous version, ~1560 lines) — all previous features kept intact (import + OCR suggestions, basics, grading/auto-approve, drag rect editor, bands, certificate template picker/editor/preview with the same props and data-testids):
   - **Types**: `OptionItem`/`MatchSet`/`CorrectValue` exported; `QInput` + `imageUrl/required/sectionId` (all optional so `ExamRoomPanel.formFromExam` keeps compiling untouched); `SectionInput`; `ExamForm` + `shuffleQuestions?/shuffleOptions?/sections?`. Helpers `itemsOf/matchOf/pairsOf/normalizeForm` exported for reuse.
   - **Sections**: «إضافة قسم» (max 30, honest warning), inline title+instructions editing, reorder up/down (array order = display order, `order` re-synced on every mutation), delete → its questions fall back to «بلا قسم» automatically. Questions render grouped under their section header cards, then a «بلا قسم» group; each question card gets a section `Select` («بلا قسم» + sections). Save payload: `sections:[{id,title,instructions,order}]` (empty-title sections dropped, questions re-mapped to surviving ids only — backend 400 rule respected).
   - **MATCH/ORDER**: added to the type selector with dedicated editors. MATCH → two columns («عناصر الطرف الأول/الثاني», add/edit/remove up to 10 each) + per-left «المقابِل الصحيح» select composing `correct=[{leftId,rightId}]`; removing an item drops its pairs. ORDER → item rows with up/down buttons composing the correct order; `options` and `correct` stay mirrored (`correct = options.map(id)`). Helper text states full-or-zero auto-grading (both types). Type switching re-initializes options/correct per type (no residue).
   - **Images**: per-question image (upload ≤2MB via `POST /api/upload` FormData `file` → `/uploads` URL, preview + remove); per-option image button for MCQ/MULTI (thumbnail + corner X to remove); per-key uploading state.
   - **Per-question tools**: `MoreVertical` dropdown per card — «إجباري» checkbox item (`required`), duplicate (full deep-copy with fresh option/item ids and remapped correct/pairs), move up/down **within its section** (siblings scoped by `sectionId ?? null`), delete (red). Card header shows a continuous number chip and a red `* إجباري` chip when required.
   - **Shuffle**: two switches «ترتيب عشوائي للأسئلة/للخيارات» in the grading section + hint that shuffling is server-side per attempt (teacher sees original order); sent as `shuffleQuestions/shuffleOptions`.
   - **Autosave**: debounced 2.5s after last change, only when `examId` exists (create stays manual-only), same `POST /api/exams` replace endpoint via shared `persist()` (never closes the editor, never calls `onSaved`). Honest status pill: «يحفظ…» / «تم الحفظ HH:MM» (only after a server success) / red error with the server message + «إعادة المحاولة». On validation/save error autosave pauses and only re-arms on the next real edit or the retry button — it never fights the server error or fakes success. Manual save button kept; saving guarded by a ref so autosave never doubles up an in-flight save.
   - **Preview tab**: «تحرير / معاينة الطالب» pill toggle at the top. Preview renders `ExamStudentPreview` (new component) — paper-styled header (title/subject/description/duration/attempts/pass/total points), sections, every question type with interactive dummy inputs, question/option images, required marks, progress bar — permanently badged «معاينة — لا تُحفظ إجابات». Zero API calls, no attempt created, works before publishing.
   - Save body now includes per contract: `imageUrl/required/sectionId/order (array index)` per question, `options` serialized as `[{id,text,imageUrl?}]` or `{lefts,rights}` for MATCH (empty sides → null), plus `shuffleQuestions/shuffleOptions/sections`. All existing data-testids preserved (`exam-builder`, `import-file-btn`, `add-question-btn`, `save-exam-btn`, `exam-question-${i}`, `answer-box-${i}`, cert tpl tests). New: `add-section-btn`, `shuffle-questions-switch`, `shuffle-options-switch`, `builder-mode-preview`, `autosave-state`, `autosave-retry-btn`.

3. **src/components/exams/ExamStudentPreview.tsx** (NEW) — see above; pure local state keyed by question index (builder questions have no server ids), RTL, responsive.

4. **src/components/exams/ExamTaker.tsx** (rewritten, autosave/timer/paper/backup logic preserved byte-for-byte where possible):
   - **Props widened (all optional, contract-shaped)**: `QPublic.imageUrl/required/sectionId`, `QPublic.options` accepts `OptItem[] | {lefts,rights}`, `ExamPublic.subjectName/ownerName/createdAt/sections`. Missing fields degrade gracefully — compiles with the current parent wiring.
   - **Auto-filled header (built-in mode only; imported-paper untouched)**: exam title, subject, teacher (`ownerName`), exam date (`createdAt`), duration, attempt counter. Student block from session store (`useAkwan`): full name read-only (identity = session, never asked); age/gradeLevel read-only when present; if missing, small inline inputs + one-shot save button labeled «يُحفظ في ملفك الشخصي» that PATCHes `/api/users/session` once (`age` int 3–120 validated client-side, `gradeLevel ≤60`), updates the store via `setUser`, then flips to read-only. Privacy note «بياناتك الخاصة تظهر لك حصراً». No schoolName here (profile dialog only).
   - **Sections**: `builtInGroups` walks the questions array **in the order the server sent** (final shuffled display order — no client reshuffling) and renders section headers + instructions, then «بلا قسم» if any; continuous numbering is array position (`no = i+1`), immune to shuffled `order` fields.
   - **Progress**: slim `Progress` bar + «أجبت X من Y» count in the status card (built-in/text modes; blank-object MATCH counted unanswered too).
   - **New answer UIs**: MATCH → per-left `Select` of rights storing `{leftId:rightId}` map; ORDER → numbered list with ↑/↓ (44px targets) storing the id array (default = displayed order); question image (`rounded`, `max-h-64`, alt=prompt); option image thumbnails beside labels; MATCH/ORDER also render compactly inside imported-paper answer boxes as best-effort.
   - **Required**: red asterisk + «إجباري» chip; on submit a 400 carrying `missingQuestionIds` (parsed from `ApiError.data`) shows «أجب عن الأسئلة الإجبارية المعلّمة قبل التسليم», stays in the exam (`doneRef` reset preserved), smooth-scrolls to the first missing question and highlights it with a red ring for 3s (`qRefs` + `missingId`). Works for manual submit; expiry auto-submit is server-bypassed per backend design.
   - Score gating (see ExamResultCard) is exported as a ready component; the taker itself keeps `onDone(summary)` unchanged.
   - Testids preserved (`exam-taker`, `exam-timer`, `exam-save-state`, `submit-exam-btn`, `answer-area-*`); new: `exam-progress`, `exam-section-*`, `exam-question-<id>`, `taker-age-input`, `taker-grade-input`, `taker-profile-save-btn`.

5. **src/components/exams/ExamGrading.tsx**:
   - `StructuredAnswer` internal component renders MATCH as «left ⟵ right» pair lists (student vs correct, per-pair green/red with the correct value shown when wrong) and ORDER as numbered sequences (per-position coloring against the correct order), parsing `question.options` JSON (`{lefts,rights}` vs array) and `question.correct` defensively; replaces the raw `responseText` line for those types (other types unchanged).
   - Age/grade level: optional `userAge/userGradeLevel` read from the result row with attempt-row fallback; rendered as a small muted line under the student name when present.
   - «بحاجة إلى إعادة اعتماد» amber badge shown when `status !== 'APPROVED'` **and** previous-approval evidence exists (`approvedAt || approvedByName || approvedSignerName` — the frozen snapshot the backend keeps), next to the status badge.
   - Per-student «وثيقة النتيجة» button opens the shared `ExamResultsSheet` dialog.
   - Testids: `student-meta`, `reapprove-badge`, `open-result-sheet-btn`.

6. **src/components/exams/ExamResultsSheet.tsx** (NEW) — the results-document dialog used by grading (and ExamResultCard): fetches `GET /api/exams/results/[resultId]/sheet` → `{html}`, renders it in a sandboxed `iframe srcDoc` (A4 portrait server document, nothing generated client-side), «طباعة» via a real print window with the same HTML, «تنزيل PDF» via `fetch('?format=pdf')` → blob → object-URL download (`AKWAN-Result-<id>.pdf`), honest loading skeleton + server error toasts.

7. **src/components/exams/ExamResultCard.tsx** (NEW) — B.5 score-gating view as a self-contained component ready to mount in the student result area: before `APPROVED` it shows «قيد المراجعة» with **no score, no stamp**; if the result went back to PENDING after a post-approval edit it additionally shows the «بحاجة إلى إعادة اعتماد» badge; when APPROVED it shows final score/max, percentage, grade label, teacher notes, the frozen `approvedStampUrl/approvedSignatureUrl` images with signer name + approval date, and the «وثيقة النتيجة النهائية» button opening ExamResultsSheet. (Not mounted by this task — the student result area lives in ExamRoomPanel, outside this task's file ownership; one-line wiring noted below.)

8. **src/components/akwan/EditProfileDialog.tsx** — added a «بيانات الاختبارات» section: العمر (number 3–120, empty = clear), الصف/المستوى الدراسي (≤60), اسم المدرسة (≤120); all three validated and sent in the **same** `PATCH /api/users/session` body as before (no second request); loaded from the session user (extended type locally); note that the data appears only on the student's own exam papers/documents.

## Integration notes (handoff)

- **ExamRoomPanel passthrough (file not owned by this task)**: the taker/grader features light up fully once the panel passes the new fields through: (a) taker `questions` mapping to include `imageUrl, required, sectionId` and pass `sections/subjectName/ownerName/createdAt` from the exam row (already returned by student GET), or simply spread the server question objects; (b) optionally mount `ExamResultCard` with the student's result row (it already receives `approvedStampUrl/approvedSignatureUrl/approvedSignerName` from the backend). Everything degrades gracefully until then — verified by type-checking against the untouched panel.
- Backend note (from 2-a): the running dev server predates `prisma generate` and rejects the new fields over HTTP until the managed dev server recycles — code + DB are already consistent; no restart was performed per task constraints.

## Verification

- `bun run lint` → **0 errors, 0 warnings**.
- `bunx tsc --noEmit` → **0 errors in all owned files** (remaining noise is pre-existing in `scripts/`, `mini-services/`, `examples/`, and unrelated `src/app/api` files).
- Dev server compile: `GET /` → 200, incremental compiles succeed, no module errors in `dev.log`.
