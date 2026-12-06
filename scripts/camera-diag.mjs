/** تشخيص سريع: لماذا لا تفتح المكالمة عبر /?call=KEY */
import { chromium } from 'playwright'

const BASE = 'http://localhost:81'
const STAMP = Date.now().toString(36)
const U = { name: 'فاحص تشخيص', email: `diag-${STAMP}@akwan.test`, password: 'DiagTest2024!' }

;(async () => {
  const browser = await chromium.launch({ args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ permissions: ['camera', 'microphone'] })
  const page = await ctx.newPage()
  page.on('console', (m) => { if (m.type() === 'error' || m.type() === 'warning') console.log('CONSOLE:', m.type(), m.text().slice(0, 220)) })
  page.on('pageerror', (e) => console.log('PAGE-ERROR:', String(e).slice(0, 300)))

  await page.goto(BASE)
  await page.waitForLoadState('domcontentloaded')
  await page.request.post(`${BASE}/api/auth/register`, { data: U })
  const res = await page.request.post(`${BASE}/api/auth/login`, { data: { email: U.email, password: U.password } })
  const data = await res.json()
  await page.evaluate((t) => { window.localStorage.setItem('akwan_uid', t) }, String(data.token))
  console.log('LOGGED:', data.user?.name)

  const meetRes = await page.request.post(`${BASE}/api/rooms/meetings`, { data: { title: 'تشخيص', durationMin: 30, participants: [] } })
  const meet = await meetRes.json()
  const keyRes = await page.request.post(`${BASE}/api/rooms/calls/group`, { data: { roomKey: `meeting-${meet.meeting.id}`, title: 'تشخيص', meetingId: meet.meeting.id } })
  const key = (await keyRes.json())?.call?.key
  console.log('KEY:', key)

  await page.goto(`${BASE}/?call=${key}`)
  await page.waitForTimeout(6000)
  console.log('URL:', page.url())
  const state = await page.evaluate(() => ({
    sectionVisible: !!document.querySelector('[data-testid="call-fullscreen-layer"]'),
    hasCallShell: !!document.querySelector('[data-testid="call-shell"]'),
    hasPrep: !!document.querySelector('[data-testid="call-prep-screen"]'),
    bodySnippet: document.body.innerText.slice(0, 500).replace(/\n+/g, ' | '),
  }))
  console.log('STATE:', JSON.stringify(state, null, 2))
  await page.screenshot({ path: '/home/z/my-project/tool-results/diag-call.png', fullPage: false })
  await browser.close()
})()
