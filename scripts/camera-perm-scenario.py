# -*- coding: utf-8 -*-
# =====[محاكاة سيناريو المستخدم: رفض الإذن ثم السماح من الإعدادات ثم إعادة المحاولة]=====
# 1) دخول المكالمة دون منح إذن مسبق — كروميوم يرفض تلقائياً (بلا علم use-fake-ui)
# 2) التحقق من حالة الواجهة: التنبيه + الأزرار
# 3) منح الإذن برمجياً (محاكاة السماح من إعدادات المتصفح)
# 4) ضغط «إعادة المحاولة» — هل تُلتقط الكاميرا فعلاً بلا إعادة تحميل؟
# المخرجات: لقطات + حالة DOM لكل مرحلة
# ========
import json
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = 'http://localhost:81'
ROOM = 'cmwf55hda0000lrmcknk4iiu7'
OUT = Path('/home/z/my-project/tool-results/cam-diag')
OUT.mkdir(parents=True, exist_ok=True)


def dump(page, tag):
    r = page.evaluate("""() => {
      const videos = [...document.querySelectorAll('video')].map((v, i) => ({
        i, hasSrc: !!v.srcObject, videoW: v.videoWidth, videoH: v.videoHeight,
        ready: v.readyState, paused: v.paused, hiddenCls: v.className.includes('hidden'),
        tile: v.closest('[data-testid="tile-local"]') ? 'LOCAL' : 'other',
        tracks: v.srcObject ? v.srcObject.getVideoTracks().map(t => ({ ready: t.readyState, enabled: t.enabled, muted: t.muted })) : [],
      }))
      const btn = document.querySelector('[data-testid="ctl-cam"]')
      const micBtn = document.querySelector('[data-testid="ctl-mic"]')
      const alerts = [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 140))
      const retry = !!document.querySelector('[data-testid="cam-retry-btn"]')
      const avatarVisible = (() => {
        const t = document.querySelector('[data-testid="tile-local"]')
        if (!t) return null
        const av = t.querySelector('span.rounded-full')
        return av ? getComputedStyle(av).display !== 'none' : false
      })()
      return { videos, camPressed: btn?.getAttribute('aria-pressed'), camCls: btn?.className.slice(0, 120),
               micIconOff: micBtn?.querySelector('.lucide-mic-off') != null,
               alerts, camRetryBtn: retry, avatarVisible }
    }""")
    print(f"\n=== {tag} ===")
    print(json.dumps(r, ensure_ascii=False, indent=1))
    page.screenshot(path=str(OUT / f'scenario-{tag}.png'))
    return r


with sync_playwright() as p:
    browser = p.chromium.launch(args=[
        '--autoplay-policy=no-user-gesture-required',
        # عمداً بلا use-fake-ui → النوافذ تُرفض تلقائياً في playwright = مستخدم رفض الإذن
    ])
    ctx = browser.new_context(viewport={'width': 1600, 'height': 950})
    page = ctx.new_page()
    errs = []
    page.on('console', lambda m: errs.append(f'[{m.type}] {m.text[:180]}') if m.type in ('error', 'warning') else None)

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
    page.wait_for_timeout(5000)

    dump(page, '1-بعد-الدخول-والرفض-التلقائي')

    # السماح من «إعدادات المتصفح» — منح الإذن لجلسة قائمة
    ctx.grant_permissions(['camera', 'microphone'], origin=BASE)
    page.wait_for_timeout(800)

    # المستخدم يضغط إعادة المحاولة من التنبيه (أو زر الكاميرا)
    if page.locator('[data-testid="cam-retry-btn"]').count() > 0:
        page.locator('[data-testid="cam-retry-btn"]').click()
    else:
        page.locator('[data-testid="ctl-cam"]').click()
    page.wait_for_timeout(3500)
    dump(page, '2-بعد-السماح-من-الإعدادات-وإعادة-المحاولة')

    print('\nconsole errors/warnings:')
    for e in errs[-20:]:
        print(' ', e)
    browser.close()
