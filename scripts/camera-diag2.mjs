/** تشخيص مفصل: وصول حالة إيقاف الكاميرا للطرف الآخر */
import { chromium } from 'playwright'

const BASE = 'http://localhost:81'
const STAMP = Date.now().toString(36)
const U1 = { name: 'فاحص أ', email: `da-${STAMP}@akwan.test`, password: 'DiagTest2024!' }
const U2 = { name: 'فاحص ب', email: `db-${STAMP}@akwan.test`, password: 'DiagTest2024!' }

async function login(page, u) {
  await page.goto(BASE)
  await page.waitForLoadState('domcontentloaded')
  await page.request.post(`${BASE}/api/auth/register`, { data: u })
  const res = await page.request.post(`${BASE}/api/auth/login`, { data: { email: u.email, password: u.password } })
  const data = await res.json()
  await page.evaluate((t) => { window.localStorage.setItem('akwan_uid', t) }, String(data.token))
  return data.user
}
async function openCall(page, key) {
  await page.goto(`${BASE}/?call=${key}`)
  await page.waitForLoadState('domcontentloaded')
  await page.waitForSelector('[data-testid="call-fullscreen-layer"], [data-testid="call-shell"], [data-testid="call-prep-screen"]', { timeout: 20000 })
  await page.waitForTimeout(2500)
}
const remoteInfo = (page) => page.evaluate(() => {
  const tiles = [...document.querySelectorAll('[data-testid^="tile-"]')].filter((t) => t.getAttribute('data-testid') !== 'tile-local')
  return tiles.map((tile) => ({
    id: tile.getAttribute('data-testid'),
    camIconGreen: !!tile.querySelector('[data-testid^="tile-cam-on"]'),
    hasRedCamOff: /الكاميرا مغلقة|cam-off/.test(tile.innerHTML) || tile.innerHTML.includes('l-camera-off'),
    videoTracks: tile.querySelector('video')?.srcObject?.getVideoTracks().length ?? 0,
    trackMuted: tile.querySelector('video')?.srcObject?.getVideoTracks()[0]?.muted ?? null,
    text: tile.textContent?.slice(0, 60),
  }))
})

;(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
  const ctxA = await browser.newContext({ permissions: ['camera', 'microphone'] })
  const ctxB = await browser.newContext({ permissions: ['camera', 'microphone'] })
  const A = await ctxA.newPage()
  const B = await ctxB.newPage()
  B.on('console', (m) => { if (m.type() === 'error') console.log('B-CONSOLE:', m.text().slice(0, 150)) })

  const ua = await login(A, U1)
  const ub = await login(B, U2)
  const meetRes = await A.request.post(`${BASE}/api/rooms/meetings`, { data: { title: 'تشخيص الإيقاف', durationMin: 30, participants: [{ id: ub.id, name: ub.name }] } })
  const meetingId = (await meetRes.json())?.meeting?.id
  const keyRes = await A.request.post(`${BASE}/api/rooms/calls/group`, { data: { roomKey: `meeting-${meetingId}`, title: 'تشخيص الإيقاف', meetingId } })
  const key = (await keyRes.json())?.call?.key
  console.log('KEY:', key)

  await openCall(A, key)
  await openCall(B, key)
  await B.waitForTimeout(4000)
  console.log('B قبل الإيقاف:', JSON.stringify(await remoteInfo(B)))

  await A.locator('[data-testid="ctl-cam"]').click()
  for (let i = 1; i <= 8; i++) {
    await B.waitForTimeout(1000)
    const info = await remoteInfo(B)
    const green = info.some((t) => t.camIconGreen)
    console.log(`B +${i}ث: green=${green}`, JSON.stringify(info))
    if (!green) { console.log('>>> وصلت حالة الإيقاف بعد', i, 'ثانية'); break }
  }

  await browser.close()
})()
