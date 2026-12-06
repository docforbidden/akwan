# Task 1-a — Sidebar menu behavior fix + unified Settings dialog

Date: 2026-11-30
Status: DONE — lint clean, tsc clean for touched files, dev server compiles and serves GET / 200.

## Files created / modified (absolute paths)

1. `/home/z/my-project/src/components/akwan/SettingsDialog.tsx` — NEW
2. `/home/z/my-project/src/components/akwan/Sidebar.tsx` — REWRITTEN in place (~603 -> ~490 lines)
3. `/home/z/my-project/src/lib/settings.ts` — EDITED (i18n dictionary block only; store untouched)

## Summary of changes

### Sidebar.tsx
- Removed auto-open: `isOpen = expanded === group.id` only (was `active || expanded === group.id`).
  `expanded` starts `null` — no group opens on load, active section only keeps its highlight
  (`bg-emerald-950 text-amber-300` + amber dot + `aria-current`).
- Click semantics: group TITLE = navigate (goSection / openProfile for `profile`) AND toggle
  expand/collapse; ARROW = pure toggle, no navigation. Single-open accordion preserved
  (`expanded` holds one id). Both toggles use functional update
  `setExpanded(prev => prev === id ? null : id)` — idempotent, never stuck on rapid taps.
- Smooth transition: sub-list wrapped in `AnimatePresence initial={false}` + `motion.div`
  `initial={{height:0,opacity:0}} animate={{height:'auto',opacity:1}} exit={{height:0,opacity:0}}`
  `transition={{duration:0.2, ease:'easeInOut'}}` + `overflow-hidden` (framer-motion v12).
- Replaced hand-rolled inline SVG with lucide `ChevronDown`, `transition-transform duration-200`
  + `rotate-180` when open. Title and arrow both have `aria-expanded`.
- Touch targets: group header `min-h-11` (44px), arrow button `h-11 w-10`, sub-items `min-h-11`.
  Desktop + mobile drawer share the same markup; RTL intact (logical props, drawer slide via isRtl).
- Removed the whole appearance region (old lines ~496-589): MODES array, mode radio, accent dots,
  language grid, notification-settings button, logout button, brand.desc note. Unused imports
  removed (Sun, Moon, MonitorCog, LogOut, SPACE_THEMES, SpaceThemeId, ThemeMode, LANGS).
- Notification center standalone row folded into the comms group as a sub-item
  `{ k: 'ng.notifications', icon: Bell, action: 'tab:notifs', badge: 'notifs' }` — destination
  `focusSection('comms','tab:notifs')` unchanged, live unread badge kept.
- New bottom bar: one compact row "الإعدادات" (Settings2 icon) -> opens SettingsDialog
  (`aria-haspopup="dialog"`). All 7 NavGroups + all sub-items and dialogs preserved.
- Sidebar still owns EditProfileDialog / AccountSettingsDialog / PhoneVerificationDialog /
  NotificationSettingsDialog; SettingsDialog delegates to them via `openSubDialog`
  (closes unified dialog first — one modal at a time).

### SettingsDialog.tsx (new)
- shadcn Dialog, `max-h-[88vh] overflow-y-auto sm:max-w-md`, RTL via document dir + logical props.
- Sections: المظهر (mode radio light/dark/auto + 4 SPACE_THEMES swatches WITH names + check mark),
  اللغة (LANGS grid), إعدادات إضافية (3 rows with icon+title+desc+direction-aware chevron:
  خصوصية الحساب -> AccountSettingsDialog, الإشعارات -> NotificationSettingsDialog,
  تعديل الملف الشخصي -> EditProfileDialog), and a destructive logout button for logged-in users.
- Real behavior: controls call `setMode/setSpace/setLang` from `useSettings` — persistence keys
  `akwan-mode` / `akwan-space` / `akwan-lang` unchanged (store untouched). Logout performs
  `DELETE /api/users/session` + `clearSessionUid()` + removes `akwan-last-email` + `setUser(null)`
  + toast `hd.logoutDone`.
- All labels are AR/EN tuples via `tr(lang, key)`.

### settings.ts
- Replaced the `ap.*` sidebar-region keys with a new `st.*` block (st.title, st.rowAria, st.desc,
  st.appearance, st.appearanceDesc, st.accent, st.extra, st.privacy, st.privacyDesc, st.notifs,
  st.notifsDesc, st.editProfile, st.editProfileDesc). Reused existing keys: th.modeTitle,
  th.light/dark/autoShort, th.modeAria, th.* theme names, hd.lang, hd.theme, hd.logout, ng.notifications.
- useSettings store / persistence mechanism NOT modified. SpaceSwitchers/AuthGate untouched
  (pre-login language/theme switchers keep working).

## New sidebar structure (main rows)
1-7. GROUPS: home, comms (+ new notifications sub-item), studio, market, wallet, profile, admin (ADMIN only)
8. "الإعدادات" row -> unified SettingsDialog
(User card + logo header remain at top; no other standalone rows.)

## Settings dialog organization
Title/desc -> المظهر (mode + accent swatches) -> separator -> اللغة -> separator ->
إعدادات إضافية (privacy / notifications / edit profile rows) -> separator -> logout -> theme hint.

## Lint result
`bun run lint` — clean, no errors or warnings introduced. `tsc --noEmit`: zero errors in the three
touched files (remaining errors are pre-existing in unrelated modules: exams, market, api routes, etc).

## Deviations from spec (with reasons)
1. Group title click = navigate + toggle (not toggle-only): title navigation is the ONLY sidebar
   path to sections home/comms/studio/market/wallet and to one's own profile, and the spec forbids
   removing destinations. Spec sentence "arrow + title must both toggle" is satisfied — both flip
   expansion; title additionally navigates.
2. Notification center row folded into comms group (with badge) instead of deleted — spec said
   "prefer folding it into SettingsDialog", but the settings dialog holds notification SETTINGS;
   the notification CENTER is a navigation destination and would have been lost. Comms sub-item
   keeps every destination while removing the standalone row from the main list.
3. Logout moved INTO SettingsDialog (spec allowed either; cleaner single-row footer).
4. Sub-item rows raised to min-h-11 (44px) for the touch-target requirement — slightly taller
   list, menu scrolls as before.
5. Removed the decorative brand.desc/sandbox note that lived inside the old appearance region
   (pure text, not a destination; decluttering).
6. `ap.aria` dictionary key deleted with its UI; `ap.title/ap.accent/ap.notifSettings` replaced by
   `st.*` keys — verified via grep that no other file referenced them.
