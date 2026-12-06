/**
 * E2E: نظام الكاميرا في مكالمات AKWAN — جلستان مستقلتان بوسائط وهمية
 * (Chromium fake device + auto-grant permissions) عبر Playwright العالمي.
 *
 * المسار الحقيقي للمستخدم: إنشاء اجتماع بالدعوة → مفتاح مكالمة جماعية → رابط
 * الدعوة /?call=KEY يفتح بيئة الاجتماع الكاملة — من جهازين مستقلين.
 *
 * يختبر إلزامياً:
 *  1) الكاميرا تفتح فعلياً (track live + enabled + videoWidth > 0 + srcObject مربوط)
 *  2) شارة «الكاميرا قيد التشغيل» + أيقونة خضراء بجوار الاسم
 *  3) فيديو المستخدم يصل لمشارك آخر (جلستا WebRTC حقيقية عبر خدمة الإشارات 3003)
 *  4) مؤشر الكاميرا المفتوحة ظاهر لدى الطرف الآخر
 *  5) إغلاق الكاميرا: الشارة تختفي فوراً والحالة تصل للطرف الآخر
 *  6) إعادة تشغيل الكاميرا تعيد الالتقاط والمعاينة والبث فعلياً
 *  7) استقلال الميكروفون عن الكاميرا (كتم الصوت لا يوقف الفيديو)
 *  8) مغادرة الاجتماع تحرر مسارات الكاميرا (tracks ended)
 */
import { chromium } from 'playwright'

const BASE = 'http://localhost:81'
const STAMP = Date.now().toString(36)
const U1 = { name: 'فاحص الكاميرا أ', email: `cam-a-${STAMP}@akwan.test`, password: 'CameraTest2024!' }
const U2 = { name: 'فاحص الكاميرا ب', email: `cam-b-${STAMP}@akwan.test`, password: 'CameraTest2024!' }
const results = []
const step = (name, ok, detail = '') => {
  results.push({ name, ok, detail })
  console.log(`${ok ? 'PASS' : 'FAIL'} | ${name}${detail ? ' | ' + detail : ''}`)
}

/** تسجيل + دخول عبر API — الكوكي httpOnly يُضبط في سياق المتصفح تلقائياً،
 *  والقيمة الموقعة تُخزن في akwan_uid كما يفعل التطبيق نفسه */
async function login(page, u) {
  await page.goto(BASE)
  await page.waitForLoadState('domcontentloaded')
  const reg = await page.request.post(`${BASE}/api/auth/register`, { data: u })
  if (!reg.ok() && reg.status() !== 409) console.log('REG-WARN:', reg.status(), await reg.text().catch(() => ''))
  const res = await page.request.post(`${BASE}/api/auth/login`, { data: { email: u.email, password: u.password } })
  const data = await res.json().catch(() => ({}))
  if (!data?.token) throw new Error(`login failed for ${u.email}: ${res.status()} ${JSON.stringify(data).slice(0, 200)}`)
  await page.evaluate((t) => {
    try {
      window.localStorage.setItem('akwan_uid', t)
      document.cookie = `akwan_uid=${t}; path=/; max-age=${60 * 60 * 24 * 30}`
    } catch {}
  }, String(data.token))
  return data.user
}

/** فتح رابط دعوة المكالمة وانتظار بيئة الاجتماع الكاملة */
async function openCall(page, key) {
  await page.goto(`${BASE}/?call=${key}`)
  await page.waitForLoadState('domcontentloaded')
  await page.waitForTimeout(3500)
  // قبول أي حوار إذن منبثق (الوسائط وهمية وأذونات السياق ممنوحة مسبقاً)
  await page.waitForSelector('[data-testid="call-fullscreen-layer"], [data-testid="call-shell"], [data-testid="call-prep-screen"]', { timeout: 20000 })
  await page.waitForTimeout(2500)
}

async function evalA(page) {
  return page.evaluate(() => {
    const v = document.querySelector('[data-testid="tile-local"] video')
    const track = v?.srcObject?.getVideoTracks?.()[0]
    const audio = v?.srcObject?.getAudioTracks?.()[0]
    return {
      hasVideoEl: !!v,
      hasSrcObject: !!v?.srcObject,
      trackLive: track ? track.readyState === 'live' : false,
      trackEnabled: track ? track.enabled : false,
      audioLive: audio ? audio.readyState === 'live' : false,
      audioEnabled: audio ? audio.enabled : false,
      videoWidth: v?.videoWidth ?? 0,
      pillVisible: !!document.querySelector('[data-testid="cam-live-pill"]'),
      camIconOnTile: !!document.querySelector('[data-testid="tile-local"] [data-testid="tile-cam-on"]'),
      camFailAlert: !!document.querySelector('[data-testid="cam-fail-alert"]'),
    }
  })
}

/** بلاطة المشارك البعيد الحقيقية — تُستبعد عناصر الأيقونات (tile-cam-on) وأزرار التثبيت (tile-pin) */
async function remoteVideo(page) {
  return page.evaluate(() => {
    const tiles = [...document.querySelectorAll('[data-testid^="tile-"]')].filter((t) => {
      const id = t.getAttribute('data-testid') ?? ''
      return id !== 'tile-local' && /^tile-[A-Za-z0-9_-]{10,}$/.test(id) && !id.startsWith('tile-cam-on') && !id.startsWith('tile-pin')
    })
    for (const tile of tiles) {
      const v = tile.querySelector('video')
      const track = v?.srcObject?.getVideoTracks?.()[0]
      if (track) return { found: true, live: track.readyState === 'live', w: v?.videoWidth ?? 0, camIcon: !!tile.querySelector('[data-testid^="tile-cam-on"]'), tileExists: true }
    }
    return { found: false, live: false, w: 0, camIcon: false, tileExists: tiles.length > 0 }
  })
}

;(async () => {
  const browser = await chromium.launch({
    args: [
      '--use-fake-ui-for-media-stream', // منح الأذونات تلقائياً بلا نافذة حوار
      '--use-fake-device-for-media-stream', // كاميرا وميكروفون وهميان بمحتوى متحرك
      '--autoplay-policy=no-user-gesture-required',
    ],
  })

  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera', 'microphone'] })
  const ctxB = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera', 'microphone'] })
  const A = await ctxA.newPage()
  const B = await ctxB.newPage()
  A.on('pageerror', (e) => console.log('PAGE-ERROR-A:', String(e).slice(0, 200)))
  B.on('pageerror', (e) => console.log('PAGE-ERROR-B:', String(e).slice(0, 200)))

  // ==== الدخول بجلستين مستقلتين ====
  const userA = await login(A, U1)
  const userB = await login(B, U2)
  step('دخول الجلسة الأولى (الجلسة تُستعاد من الكوكي والتوقيع)', !!userA?.id, userA?.name ?? '')
  step('دخول الجلسة الثانية', !!userB?.id, userB?.name ?? '')

  // ==== إنشاء اجتماع بدعوة الجلسة الثانية عبر API (المسار الخادمي الحقيقي) ====
  const meetRes = await A.request.post(`${BASE}/api/rooms/meetings`, {
    data: { title: 'اختبار الكاميرا الجذري', agenda: 'اختبار إرسال واستقبال فيديو حقيقي', durationMin: 30, participants: [{ id: userB.id, name: userB.name }] },
  })
  const meet = await meetRes.json().catch(() => ({}))
  const meetingId = meet?.meeting?.id ?? meet?.id
  step('إنشاء الاجتماع بدعوة الطرف الثاني', !!meetingId, meetRes.status().toString())

  // ==== حجز مفتاح المكالمة الجماعية لغرفة الاجتماع ====
  const keyRes = await A.request.post(`${BASE}/api/rooms/calls/group`, {
    data: { roomKey: `meeting-${meetingId}`, title: 'اختبار الكاميرا الجذري', meetingId },
  })
  const keyData = await keyRes.json().catch(() => ({}))
  const callKey = keyData?.call?.key
  step('حجز مفتاح المكالمة الجماعية', !!callKey, keyRes.status().toString())

  // ==== الطرف الأول يفتح رابط الدعوة ====
  await openCall(A, callKey)
  const inCallA = await A.locator('[data-testid="call-shell"], [data-testid="call-fullscreen-layer"]').count()
  step('فتح بيئة الاجتماع الكاملة (الجلسة الأولى)', inCallA > 0)

  // ==== فحص الكاميرا الفعلية محلياً ====
  let camA = await evalA(A)
  step('الكاميرا مفتوحة فعلياً (مسار حي ومفعّل)', camA.trackLive && camA.trackEnabled, JSON.stringify({ live: camA.trackLive, enabled: camA.trackEnabled }))
  step('المعاينة المحلية تعرض إطارات فعلاً (videoWidth>0)', camA.videoWidth > 0, `videoWidth=${camA.videoWidth}`)
  step('شارة «الكاميرا قيد التشغيل» ظاهرة', camA.pillVisible)
  step('أيقونة كاميرا خضراء بجوار اسمي', camA.camIconOnTile)
  step('لا تنبيه فشل وهمي والكاميرا تعمل', !camA.camFailAlert)

  // ==== الطرف الثاني يفتح نفس الرابط ====
  await openCall(B, callKey)
  const inCallB = await B.locator('[data-testid="call-shell"], [data-testid="call-fullscreen-layer"]').count()
  step('انضمام الجلسة الثانية لنفس المكالمة', inCallB > 0)

  // ==== استقبال الفيديو الحقيقي عبر WebRTC (اتجاهان) ====
  await B.waitForTimeout(4500)
  const rvB = await remoteVideo(B)
  step('فيديو الجلسة الأولى يصل للجلسة الثانية (WebRTC حقيقي)', rvB.found && rvB.live && rvB.w > 0, JSON.stringify(rvB))
  step('مؤشر الكاميرا المفتوحة ظاهر لدى الطرف الآخر', rvB.camIcon)

  const rvA = await remoteVideo(A)
  step('فيديو الجلسة الثانية يصل للجلسة الأولى (اتجاهان)', rvA.found && rvA.live && rvA.w > 0, JSON.stringify(rvA))

  // ==== إغلاق الكاميرا (الجلسة الأولى) — الشارة تختفي والحالة تصل للآخر ====
  await A.locator('[data-testid="ctl-cam"]').click()
  await A.waitForTimeout(2500)
  camA = await evalA(A)
  step('إيقاف الكاميرا: الشارة تختفي والمسار يتحرر فعلاً', !camA.pillVisible && !camA.trackLive, JSON.stringify({ pill: camA.pillVisible, trackLive: camA.trackLive }))

  await B.waitForTimeout(2500)
  const rvB2 = await remoteVideo(B)
  step('حالة إيقاف الكاميرا وصلت للطرف الآخر (أيقونة حمراء لا خضراء)', rvB2.tileExists && !rvB2.camIcon, JSON.stringify(rvB2))

  // ==== إعادة تشغيل الكاميرا — تعيد الالتقاط والمعاينة والبث فعلياً ====
  await A.locator('[data-testid="ctl-cam"]').click()
  await A.waitForTimeout(3000)
  camA = await evalA(A)
  step('إعادة تشغيل الكاميرا تعيد الالتقاط والمعاينة فعلياً', camA.trackLive && camA.trackEnabled && camA.videoWidth > 0 && camA.pillVisible, JSON.stringify(camA))

  await B.waitForTimeout(2500)
  const rvB3 = await remoteVideo(B)
  step('بث الفيديو يعود للطرف الآخر بعد إعادة التشغيل', rvB3.found && rvB3.live && rvB3.w > 0, JSON.stringify(rvB3))

  // ==== استقلال الميكروفون: كتم الصوت لا يوقف الفيديو ====
  await A.locator('[data-testid="ctl-mic"]').click()
  await A.waitForTimeout(1800)
  camA = await evalA(A)
  step('استقلال الأجهزة: كتم الميكروفون لا يوقف الكاميرا', camA.audioEnabled === false && camA.trackEnabled === true, JSON.stringify({ audioEnabled: camA.audioEnabled, videoEnabled: camA.trackEnabled }))
  await A.locator('[data-testid="ctl-mic"]').click()

  // ==== مغادرة الاجتماع تحرر المسارات ====
  await A.locator('[data-testid="ctl-leave"]').click()
  await A.waitForTimeout(2500)
  const released = await A.evaluate(() => {
    const videos = document.querySelectorAll('video')
    let live = 0
    for (const v of videos) {
      const tr = v.srcObject?.getVideoTracks?.()[0]
      if (tr && tr.readyState === 'live') live++
    }
    return { videos: videos.length, liveTracks: live, backToLobby: !document.querySelector('[data-testid="call-shell"]') && !document.querySelector('[data-testid="call-fullscreen-layer"]') }
  })
  step('المغادرة تعيد اللوبي وتحرر مسارات الكاميرا', released.backToLobby && released.liveTracks === 0, JSON.stringify(released))

  await browser.close()
  const failed = results.filter((r) => !r.ok)
  console.log(`\n===== النتيجة: ${results.length - failed.length}/${results.length} ناجحة =====`)
  if (failed.length) {
    console.log('الفاشلة:')
    for (const f of failed) console.log(' -', f.name, f.detail)
    process.exit(1)
  }
})().catch((e) => {
  console.error('FATAL:', e?.message ?? e)
  process.exit(2)
})
