# -*- coding: utf-8 -*-
# =====[تحقق شامل بعد إصلاح الكاميرا — ثلاثة سيناريوهات]=====
# أ) جهاز وهمي عادي (نمط أخضر) — يجب: يعمل، زر ON أخضر مستعاد، بلا تحذير لا-صورة
# ب) جهاز وهمي أسود (black.y4m) — حالة المستخدم: مسار حي + إطارات سوداء
#    يجب: الزر ON أخضر + تنبيه «مفتوحة ولا تصل صورة» + كبسولة كهرمانية بعد ~6ث
# ج) بلا أي جهاز — يجب: رسالة NotFoundError المحسّنة (بلا كاميرا حقيقية/نافذة معاينة)
# ========
import json
import subprocess
from pathlib import Path

from playwright.sync_api import sync_playwright

BASE = 'http://localhost:81'
ROOM = 'cmwf55hda0000lrmcknk4iiu7'
OUT = Path('/home/z/my-project/tool-results/cam-diag')
OUT.mkdir(parents=True, exist_ok=True)


def enter_call(page):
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


def probe(page, tag, wait_ms=9000):
    page.wait_for_timeout(wait_ms)
    r = page.evaluate("""() => {
      const v = [...document.querySelectorAll('video')].find(x => x.closest('[data-testid="tile-local"]'))
      const btn = document.querySelector('[data-testid="ctl-cam"]')
      return {
        localVideoW: v?.videoWidth ?? -1,
        camPressed: btn?.getAttribute('aria-pressed'),
        camOnCls: btn?.className.includes('call-ctl-on'),
        camOffCls: btn?.className.includes('call-ctl-off'),
        camUnavailCls: btn?.className.includes('call-ctl-unavail'),
        camIconOff: !!btn?.querySelector('.lucide-camera-off'),
        greenPill: !!document.querySelector('[data-testid="tile-cam-on"]'),
        amberPill: !!document.querySelector('[data-testid="tile-cam-nosignal"]'),
        noPicAlert: document.querySelector('[data-testid="cam-nopicture-alert"]')?.textContent.slice(0, 90) ?? null,
        failAlert: document.querySelector('[data-testid="cam-fail-alert"]')?.textContent.slice(0, 130) ?? null,
      }
    }""")
    print(f'\n=== {tag} ===')
    print(json.dumps(r, ensure_ascii=False, indent=1))
    page.screenshot(path=str(OUT / f'fix-{tag}.png'))
    return r


def main() -> int:
    with sync_playwright() as p:
        # ==== أ) الجهاز الوهمي الأخضر — السيناريو الصحي ====
        b = p.chromium.launch(args=[
            '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 1600, 'height': 950})
        ctx.grant_permissions(['camera', 'microphone'], origin=BASE)
        page = ctx.new_page()
        enter_call(page)
        a = probe(page, 'A-جهاز-أخضر-سليم')
        # دورة إيقاف/تشغيل للتأكد من إعادة الربط القسرية
        page.locator('[data-testid="ctl-cam"]').click()
        page.wait_for_timeout(2200)
        page.locator('[data-testid="ctl-cam"]').click()
        page.wait_for_timeout(3500)
        a2 = probe(page, 'A2-بعد-دورة-إيقاف-وتشغيل', 3000)
        b.close()

        # ==== ب) الجهاز الأسود — حالة المستخدم بالضبط ====
        b = p.chromium.launch(args=[
            '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required',
            '--use-file-for-fake-video-capture=/tmp/black.y4m'])
        ctx = b.new_context(viewport={'width': 1600, 'height': 950})
        ctx.grant_permissions(['camera', 'microphone'], origin=BASE)
        page = ctx.new_page()
        enter_call(page)
        # مهلة أطول: المرصد يحتاج 5 عينات متتالية (~6ث بعد مهلة السماح)
        black = probe(page, 'B-جهاز-أسود-مفتوح-بلا-صورة', 14000)
        b.close()

        # ==== ج) بلا أي جهاز ====
        b = p.chromium.launch(args=['--autoplay-policy=no-user-gesture-required'])
        ctx = b.new_context(viewport={'width': 1600, 'height': 950})
        ctx.grant_permissions(['camera', 'microphone'], origin=BASE)
        page = ctx.new_page()
        enter_call(page)
        c = probe(page, 'C-بلا-أي-جهاز', 6000)
        b.close()

    print('\n===== الخلاصة =====')
    print('أ) أخضر سليم: camOn + بلا تحذير:', a['camPressed'] == 'true' and a['noPicAlert'] is None and a['camOnCls'])
    print('أ2) دورة إيقاف/تشغيل تعمل:', a2['camPressed'] == 'true' and a2['localVideoW'] > 0 and a2['noPicAlert'] is None)
    print('ب) أسود → تنبيه صادق:', black['camPressed'] == 'true' and black['noPicAlert'] is not None and black['amberPill'])
    print('ج) بلا جهاز → رسالة محسّنة:', (c['failAlert'] or '').find('نافذة معاينة') >= 0)
    return 0


if __name__ == '__main__':
    import sys
    sys.exit(main())
