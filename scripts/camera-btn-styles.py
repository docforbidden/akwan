# -*- coding: utf-8 -*-
# فحص أنماط أزرار التحكم الفعلية (computed styles) مقابل حالة الوسائط
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = 'http://localhost:81'
ROOM = 'cmwf55hda0000lrmcknk4iiu7'

with sync_playwright() as p:
    browser = p.chromium.launch(args=[
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--autoplay-policy=no-user-gesture-required',
    ])
    ctx = browser.new_context(viewport={'width': 1600, 'height': 950})
    ctx.grant_permissions(['camera', 'microphone'], origin=BASE)
    page = ctx.new_page()
    page.goto(BASE, wait_until='networkidle', timeout=60000)
    page.wait_for_timeout(1500)
    page.get_by_label('البريد الإلكتروني').fill('author@akwan.sa')
    page.get_by_label('كلمة المرور').fill('akwan1234')
    page.get_by_role('button', name='دخول', exact=True).click()
    page.wait_for_timeout(3200)
    page.get_by_role('button', name='ورشات وغرف جماعية').first.click()
    page.wait_for_timeout(3800)
    page.get_by_role('tab', name='غرفي').first.click(timeout=8000)
    page.wait_for_timeout(2200)
    btn = page.locator(f'[data-testid="mine-enter-{ROOM}"]').first
    btn.scroll_into_view_if_needed(timeout=8000)
    btn.click(timeout=6000)
    page.locator('[data-testid="call-control-bar"]').wait_for(timeout=25000)
    page.wait_for_timeout(6000)

    def btn_state(tag):
        return page.evaluate("""(tag) => {
          const el = document.querySelector(`[data-testid="${tag}"]`)
          if (!el) return null
          const cs = getComputedStyle(el)
          const inner = el.querySelector('svg') ? 'svg:' + el.querySelector('svg').getAttribute('class').slice(0,40) : ''
          return { bg: cs.backgroundColor, border: cs.borderColor, cls: el.className.slice(0,140), inner, pressed: el.getAttribute('aria-pressed') }
        }""", tag)

    print('== cam ON / mic ON (بعد الدخول) ==')
    print('ctl-cam:', json.dumps(btn_state('ctl-cam'), ensure_ascii=False))
    print('ctl-mic:', json.dumps(btn_state('ctl-mic'), ensure_ascii=False))

    # أوقف الكاميرا ثم افحص
    page.locator('[data-testid="ctl-cam"]').click()
    page.wait_for_timeout(2000)
    print('== بعد إيقاف الكاميرا ==')
    print('ctl-cam:', json.dumps(btn_state('ctl-cam'), ensure_ascii=False))

    # شغّل الكاميرا ثم افحص
    page.locator('[data-testid="ctl-cam"]').click()
    page.wait_for_timeout(3000)
    print('== بعد إعادة التشغيل ==')
    print('ctl-cam:', json.dumps(btn_state('ctl-cam'), ensure_ascii=False))

    browser.close()
