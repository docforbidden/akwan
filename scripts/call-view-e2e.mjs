/**
 * E2E: أدوات العرض داخل بيئة الاجتماع — أكوان
 *  1) زر التوزيع الشبكي يُقسم المساحة بالتساوي على جميع المشاركين (بلا تمرير)
 *  2) النقر على بلاطة أي مستخدم يكبّرها لملء المساحة (شبكة → عرض متحدث + تثبيت)
 *  3) الضغطة الثانية تُلغي التكبير، وتكبير مشارك آخر من الشريط يعمل أيضاً
 *  4) مشاركة الشاشة لأي مستخدم يمنح الصلاحيات:
 *     • عضو مُطفأ صلاحيتُه: زر المشاركة معطّل واضح
 *     • منح الصلاحية أثناء المكالمة: الزر يتفعل لحظياً (perm:sync بلا خروج)
 *     • العضو المصرح له يشارك فعلاً وشاشته تُعرض للطرف الآخر في المنصة
 *     • تكبير المشارك المشارك والعودة، ثم إيقاف المشاركة يعيد التوزيع التلقائي
 */
import { chromium } from 'playwright'

const BASE = 'http://localhost:81'
const STAMP = Date.now().toString(36)
const U1 = { name: 'مالك الغرفة أ', email: `view-a-${STAMP}@akwan.test`, password: 'ViewTest2024!' }
const U2 = { name: 'العضو ب', email: `view-b-${STAMP}@akwan.test`, password: 'ViewTest2024!' }
const results = []
const step = (name, ok, detail = '') => {
  results.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`)
}

async function login(page, u) {
  await page.goto(BASE)
  await page.waitForLoadState('domcontentloaded')
  const reg = await page.request.post(`${BASE}/api/auth/register`, { data: u })
  if (!reg.ok() && reg.status() !== 409) console.log('REG-WARN:', reg.status())
  const res = await page.request.post(`${BASE}/api/auth/login`, { data: { email: u.email, password: u.password } })
  const data = await res.json().catch(() => ({}))
  if (!data?.token) throw new Error(`login failed for ${u.email}`)
  await page.evaluate((t) => {
    try {
      window.localStorage.setItem('akwan_uid', t)
      document.cookie = `akwan_uid=${t}; path=/; max-age=${60 * 60 * 24 * 30}`
    } catch {}
  }, String(data.token))
  return data.user
}

async function openCall(page, key) {
  await page.goto(`${BASE}/?call=${key}`)
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(3500)
  await page.waitForSelector('[data-testid="call-fullscreen-layer"], [data-testid="call-shell"]', { timeout: 20000 })
  await page.waitForTimeout(2500)
}

/** بلاطات المشاركين الحقيقية — تستبعد الأيقونات وأزرار التكبير */
function remoteTiles() {
  return [...document.querySelectorAll('[data-testid^="tile-"]')].filter((t) => {
    const id = t.getAttribute('data-testid') ?? ''
    return id !== 'tile-local' && /^tile-[A-Za-z0-9_-]{10,}$/.test(id) && !id.startsWith('tile-cam') && !id.startsWith('tile-pin') && !id.startsWith('tile-unpin')
  })
}

;(async () => {
  const browser = await chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream',
      '--use-fake-device-for-media-stream',
      '--auto-select-desktop-capture-source=Entire screen',
      '--autoplay-policy=no-user-gesture-required',
    ],
  })
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera', 'microphone'] })
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera', 'microphone'] })
  const A = await ctxA.newPage()
  const B = await ctxB.newPage()
  A.on('pageerror', (e) => console.log('PAGE-ERROR-A:', String(e).slice(0, 200)))
  B.on('pageerror', (e) => console.log('PAGE-ERROR-B:', String(e).slice(0, 200)))

  // ==== الدخول والغرفة المشتركة ====
  const userA = await login(A, U1)
  const userB = await login(B, U2)
  step('دخول الجلستين', Boolean(userA?.id && userB?.id))

  const roomRes = await A.request.post(`${BASE}/api/rooms/shared`, {
    data: { title: `غرفة اختبار العرض ${STAMP}`, description: 'اختبار التكبير والتوزيع الشبكي ومشاركة الشاشة', roomType: 'open', videoEnabled: true, joinMode: 'OPEN', visibility: 'PUBLIC' },
  })
  const room = (await roomRes.json().catch(() => ({})))?.room
  step('إنشاء الغرفة المشتركة بالفيديو', Boolean(room?.id), roomRes.status().toString())

  const joinRes = await B.request.post(`${BASE}/api/rooms/shared/${room.id}/join`, { data: {} })
  step('انضمام العضو ب للغرفة (OPEN)', joinRes.ok(), joinRes.status().toString())

  // إطفاء صلاحية مشاركة الشاشة عن جميع الأعضاء قبل الدخول
  const denyRes = await A.request.patch(`${BASE}/api/rooms/shared/${room.id}/permissions`, {
    data: { action: 'apply', targets: 'ALL', perms: { allowScreenShare: false } },
  })
  step('إطفاء صلاحية مشاركة الشاشة عن الأعضاء', denyRes.ok(), denyRes.status().toString())

  const keyRes = await A.request.post(`${BASE}/api/rooms/calls/group`, {
    data: { roomKey: `shared-${room.id}`, title: 'اختبار أدوات العرض' },
  })
  const callKey = (await keyRes.json().catch(() => ({})))?.call?.key
  step('حجز مفتاح مكالمة الغرفة', Boolean(callKey))

  // ==== الدخول للمكالمة ====
  await openCall(A, callKey)
  await openCall(B, callKey)
  const inCallA = await A.locator('[data-testid="call-shell"], [data-testid="call-fullscreen-layer"]').count()
  const inCallB = await B.locator('[data-testid="call-shell"], [data-testid="call-fullscreen-layer"]').count()
  step('دخول الطرفين بيئة الاجتماع', inCallA > 0 && inCallB > 0)

  await B.waitForTimeout(5000)
  const rvA = await A.evaluate(() => {
    const tiles = [...document.querySelectorAll('[data-testid^="tile-"]')].filter((t) => {
      const id = t.getAttribute('data-testid') ?? ''
      return id !== 'tile-local' && !id.startsWith('tile-cam') && !id.startsWith('tile-pin') && !id.startsWith('tile-unpin') && /^tile-[A-Za-z0-9_-]{10,}$/.test(id)
    })
    return tiles.some((t) => t.querySelector('video')?.srcObject?.getVideoTracks?.()[0]?.readyState === 'live')
  })
  step('فيديو العضو ب يصل للمالك (WebRTC)', rvA)

  // ==== 1) زر التوزيع الشبكي: تقسيم متساوٍ لكل المشاركين ====
  await A.locator('[data-testid="ctl-layout"]').click()
  await A.waitForTimeout(1200)
  const grid = await A.evaluate(() => {
    const g = document.querySelector('[data-testid="stage-grid"]')
    if (!g) return null
    const tiles = [...g.querySelectorAll(':scope > div > div')]
    const boxes = tiles.map((t) => {
      const r = t.getBoundingClientRect()
      return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) }
    })
    return { count: tiles.length, boxes, noScroll: g.scrollHeight <= g.clientHeight + 4 }
  })
  const sameW = grid?.boxes?.length === 2 && grid.boxes[0].w === grid.boxes[1].w
  const sameH = grid?.boxes?.length === 2 && grid.boxes[0].h === grid.boxes[1].h
  const sideBySide = grid?.boxes?.length === 2 && grid.boxes[0].x !== grid.boxes[1].x && grid.boxes[0].y === grid.boxes[1].y
  step('التوزيع الشبكي يعرض بلاطتي الطرفين', grid?.count === 2, JSON.stringify(grid?.boxes))
  step('التقسيم متساوٍ تماماً (عرض وارتفاع متطابقان جنباً إلى جنب)', sameW && sameH && sideBySide, JSON.stringify({ sameW, sameH, sideBySide }))
  step('الشبكة تملأ المساحة بلا تمرير', grid?.noScroll === true)

  // ==== 2) النقر على بلاطة الآخر يكبّرها لملء المساحة ====
  await A.evaluate(() => {
    const tiles = [...document.querySelectorAll('[data-testid="stage-grid"] > div > div')].filter((t) => /^tile-[A-Za-z0-9_-]{10,}$/.test(t.getAttribute('data-testid') ?? ''))
    tiles[tiles.length - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await A.waitForTimeout(1200)
  const enlarged = await A.evaluate((bName) => {
    const remoteTiles = () => [...document.querySelectorAll('[data-testid^="tile-"]')].filter((t) => {
      const id = t.getAttribute('data-testid') ?? ''
      return id !== 'tile-local' && !id.startsWith('tile-cam') && !id.startsWith('tile-pin') && !id.startsWith('tile-unpin') && /^tile-[A-Za-z0-9_-]{10,}$/.test(id)
    })
    const unpin = document.querySelector('[data-testid="tile-unpin"]')
    const strip = document.querySelector('[data-testid="call-participant-strip"]')
    const main = remoteTiles().filter((t) => !strip?.contains(t))
    const label = main[0]?.querySelector('span')?.textContent ?? ''
    const gridGone = !document.querySelector('[data-testid="stage-grid"]')
    return { unpin: !!unpin, gridGone, mainLabel: label, hasB: label.includes(bName) }
  }, U2.name)
  step('النقر على بلاطة العضو في الشبكة يعود لعرض المتحدث مع التكبير', enlarged.unpin && enlarged.gridGone)
  step('البلاطة المكبّرة هي العضو ب فعلاً وتمتلئ بالمساحة الرئيسية', enlarged.hasB, enlarged.mainLabel)

  // ==== 3) الضغطة الثانية (أو زر الإلغاء) تعيد التوزيع التلقائي ====
  await A.locator('[data-testid="tile-unpin"]').first().click()
  await A.waitForTimeout(1000)
  const unpinned = await A.evaluate(() => ({
    pinBack: !!document.querySelector('[data-testid="tile-pin"]'),
    unpinGone: !document.querySelector('[data-testid="tile-unpin"]'),
    stripBack: !!document.querySelector('[data-testid="call-participant-strip"]'),
  }))
  step('إلغاء التكبير يعيد البلاطة للشريط والتوزيع التلقائي', unpinned.pinBack && unpinned.unpinGone && unpinned.stripBack)

  // تكبير من الشريط مباشرة — نفس السلوك (نستهدف بلاطة الطرف الآخر تحديداً)
  await A.evaluate(() => {
    const strip = document.querySelector('[data-testid="call-participant-strip"]')
    const remote = [...(strip?.querySelectorAll('[data-testid^="tile-"]') ?? [])].filter((t) => /^tile-[A-Za-z0-9_-]{10,}$/.test(t.getAttribute('data-testid') ?? ''))
    remote[0]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await A.waitForTimeout(1000)
  const enlargeFromStrip = await A.evaluate(() => !!document.querySelector('[data-testid="tile-unpin"]'))
  step('النقر على بلاطة الشريط يكبّر المشارك أيضاً', enlargeFromStrip)
  await A.locator('[data-testid="tile-unpin"]').first().click()
  await A.waitForTimeout(800)

  // ==== 4) مشاركة الشاشة لأي مستخدم يُمنح الصلاحية ====
  // العضو ب صلاحيته مطفأة: الزر معطل داخل القائمة
  await B.locator('[data-more-toggle]').click()
  await B.waitForTimeout(700)
  const deniedBtn = await B.evaluate(() => {
    const btn = document.querySelector('[data-testid="ctl-share"]')
    return { exists: !!btn, disabled: btn?.disabled === true, title: btn?.getAttribute('title') ?? '' }
  })
  step('زر مشاركة الشاشة معطّل للعضو المُطفأ صلاحيتُه', deniedBtn.exists && deniedBtn.disabled, JSON.stringify(deniedBtn))
  await B.keyboard.press('Escape')

  // المنح اللحظي أثناء المكالمة من لوحة الصلاحيات (perm:sync)
  const grantRes = await A.request.patch(`${BASE}/api/rooms/shared/${room.id}/permissions`, {
    data: { action: 'apply', targets: 'ALL', perms: { allowScreenShare: true } },
  })
  step('منح صلاحية المشاركة أثناء المكالمة (خادمياً)', grantRes.ok(), grantRes.status().toString())
  await B.waitForTimeout(2500)

  await B.locator('[data-more-toggle]').click()
  await B.waitForTimeout(700)
  const allowedBtn = await B.evaluate(() => {
    const btn = document.querySelector('[data-testid="ctl-share"]')
    return { exists: !!btn, disabled: btn?.disabled === true, label: btn?.textContent?.trim() ?? '' }
  })
  step('الزر يتفعل لحظياً بعد المنح — بلا خروج ودخول', allowedBtn.exists && !allowedBtn.disabled && allowedBtn.label === 'مشاركة الشاشة', JSON.stringify(allowedBtn))

  // العضو ب يشارك شاشته فعلاً — والقائمة تصدق الحالة (الخيار يصبح إيقاف المشاركة)
  await B.locator('[data-testid="ctl-share"]').click()
  await B.waitForTimeout(4000)
  await B.locator('[data-more-toggle]').click()
  await B.waitForTimeout(700)
  const sharingB = await B.evaluate(() => {
    const btn = document.querySelector('[data-testid="ctl-share"]')
    return { label: btn?.textContent?.trim() ?? '', disabled: btn?.disabled === true, stopLabel: (btn?.textContent ?? '').includes('إيقاف المشاركة') }
  })
  step('العضو ب بدأ المشاركة فعلاً (الخيار أصبح إيقاف المشاركة)', sharingB.stopLabel && !sharingB.disabled, JSON.stringify(sharingB))
  await B.keyboard.press('Escape')

  // شاشة ب تصل للمالك في المنصة الرئيسية (بلاطة ب تُرقّى للمنصة)
  await A.waitForTimeout(3000)
  const shareAtA = await A.evaluate(() => {
    const remoteTiles = () => [...document.querySelectorAll('[data-testid^="tile-"]')].filter((t) => {
      const id = t.getAttribute('data-testid') ?? ''
      return id !== 'tile-local' && !id.startsWith('tile-cam') && !id.startsWith('tile-pin') && !id.startsWith('tile-unpin') && /^tile-[A-Za-z0-9_-]{10,}$/.test(id)
    })
    const strip = document.querySelector('[data-testid="call-participant-strip"]')
    const main = remoteTiles().filter((t) => !strip?.contains(t))
    return { mainHasB: main.length > 0, mainW: Math.round(main[0]?.getBoundingClientRect().width ?? 0), stageW: Math.round(document.querySelector('[data-testid="call-stage"]')?.getBoundingClientRect().width ?? 0) }
  })
  step('شاشة العضو ب تُعرض في المنصة الرئيسية للمالك (تمتلئ المساحة)', shareAtA.mainHasB && shareAtA.mainW > shareAtA.stageW * 0.6, JSON.stringify(shareAtA))

  // تكبير المشارك الآخر أثناء مشاركته ثم الإلغاء
  await A.evaluate(() => {
    const remoteTiles = () => [...document.querySelectorAll('[data-testid^="tile-"]')].filter((t) => {
      const id = t.getAttribute('data-testid') ?? ''
      return id !== 'tile-local' && !id.startsWith('tile-cam') && !id.startsWith('tile-pin') && !id.startsWith('tile-unpin') && /^tile-[A-Za-z0-9_-]{10,}$/.test(id)
    })
    const strip = document.querySelector('[data-testid="call-participant-strip"]')
    const main = remoteTiles().filter((t) => !strip?.contains(t))
    main[0]?.querySelector('[data-testid="tile-pin"]')?.click()
  })
  await A.waitForTimeout(900)
  const pinnedDuringShare = await A.evaluate(() => !!document.querySelector('[data-testid="tile-unpin"]'))
  step('تكبير مشارك آخر أثناء المشاركة يعمل (التثبيت يتجاوز)', pinnedDuringShare)
  await A.locator('[data-testid="tile-unpin"]').first().click()
  await A.waitForTimeout(700)

  // إيقاف المشاركة يعيد الحالة الصادقة عند الطرفين — بلاطة ب تعود للشريط
  // (أو تبقى في المنصة إن صارت المتحدث النشط بالقياس الصوتي — كلاهما صحيح)
  await B.locator('[data-more-toggle]').click()
  await B.waitForTimeout(700)
  await B.locator('[data-testid="ctl-share"]').click()
  await B.waitForTimeout(3000)
  const backAtA = await A.evaluate(() => {
    const strip = document.querySelector('[data-testid="call-participant-strip"]')
    const remoteTiles = () => [...document.querySelectorAll('[data-testid^="tile-"]')].filter((t) => {
      const id = t.getAttribute('data-testid') ?? ''
      return id !== 'tile-local' && !id.startsWith('tile-cam') && !id.startsWith('tile-pin') && !id.startsWith('tile-unpin') && /^tile-[A-Za-z0-9_-]{10,}$/.test(id)
    })
    const remote = remoteTiles()
    return {
      remoteVisible: remote.length > 0,
      remoteInStrip: remote.some((t) => strip?.contains(t)),
      noSharingBadge: remote.every((t) => !t.querySelector('span[title="يشارك"]')),
    }
  })
  const stopLabelB = await B.evaluate(() => {
    return { menuOpen: !!document.querySelector('[data-testid="call-more-menu"]') }
  })
  step('إيقاف المشاركة يعيد حالة بلاطة ب الطبيعية عند الطرف الآخر', backAtA.remoteVisible && backAtA.noSharingBadge, JSON.stringify(backAtA))

  // ==== الخلاصة ====
  const failed = results.filter((r) => !r.ok)
  console.log(`\n===== ${results.length - failed.length}/${results.length} PASS =====`)
  if (failed.length) {
    console.log('FAILED:', failed.map((f) => f.name).join(' | '))
    process.exitCode = 1
  }
  await browser.close()
})().catch((e) => {
  console.error('FATAL:', e)
  process.exit(1)
})
