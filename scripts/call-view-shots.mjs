/** لقطة بصرية سريعة: التوزيع الشبكي المتساوي + تكبير مشارك بالنقر */
import { chromium } from 'playwright'

const BASE = 'http://localhost:81'
const STAMP = Date.now().toString(36)
const U1 = { name: 'مصوّر أ', email: `shot-a-${STAMP}@akwan.test`, password: 'Shot2024!' }
const U2 = { name: 'مصوّر ب', email: `shot-b-${STAMP}@akwan.test`, password: 'Shot2024!' }

async function login(page, u) {
  await page.goto(BASE)
  await page.waitForLoadState('domcontentloaded')
  await page.request.post(`${BASE}/api/auth/register`, { data: u }).catch(() => {})
  const res = await page.request.post(`${BASE}/api/auth/login`, { data: { email: u.email, password: u.password } })
  const data = await res.json().catch(() => ({}))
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
  await page.waitForSelector('[data-testid="call-shell"], [data-testid="call-fullscreen-layer"]', { timeout: 20000 })
  await page.waitForTimeout(3000)
}

;(async () => {
  const browser = await chromium.launch({
    args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'],
  })
  const ctxA = await browser.newContext({ viewport: { width: 1440, height: 900 }, permissions: ['camera', 'microphone'] })
  const ctxB = await browser.newContext({ viewport: { width: 1280, height: 800 }, permissions: ['camera', 'microphone'] })
  const A = await ctxA.newPage()
  const B = await ctxB.newPage()

  const userA = await login(A, U1)
  const userB = await login(B, U2)
  const roomRes = await A.request.post(`${BASE}/api/rooms/shared`, {
    data: { title: `لقطة شبكة ${STAMP}`, roomType: 'open', videoEnabled: true, joinMode: 'OPEN', visibility: 'PUBLIC' },
  })
  const room = (await roomRes.json())?.room
  await B.request.post(`${BASE}/api/rooms/shared/${room.id}/join`, { data: {} })
  const keyRes = await A.request.post(`${BASE}/api/rooms/calls/group`, { data: { roomKey: `shared-${room.id}`, title: 'لقطة' } })
  const callKey = (await keyRes.json())?.call?.key

  await openCall(A, callKey)
  await openCall(B, callKey)
  await A.waitForTimeout(6000)

  // 1) التوزيع الشبكي المتساوي
  await A.locator('[data-testid="ctl-layout"]').click()
  await A.waitForTimeout(1500)
  await A.screenshot({ path: '/tmp/shot-grid.png' })

  // 2) تكبير بلاطة الآخر بالنقر
  await A.evaluate(() => {
    const tiles = [...document.querySelectorAll('[data-testid="stage-grid"] > div > div')].filter((t) => /^tile-[A-Za-z0-9_-]{10,}$/.test(t.getAttribute('data-testid') ?? ''))
    tiles[tiles.length - 1]?.dispatchEvent(new MouseEvent('click', { bubbles: true }))
  })
  await A.waitForTimeout(1500)
  await A.screenshot({ path: '/tmp/shot-enlarged.png' })

  // 3) لقطة مكالمة ب (مقاس أصغر — شريط علوي عائم وشبكة)
  await B.locator('[data-testid="ctl-layout"]').click()
  await B.waitForTimeout(1500)
  await B.screenshot({ path: '/tmp/shot-grid-b.png' })

  console.log('shots saved: /tmp/shot-grid.png /tmp/shot-enlarged.png /tmp/shot-grid-b.png')
  await browser.close()
})().catch((e) => { console.error('FATAL:', e); process.exit(1) })
