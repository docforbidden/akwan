# -*- coding: utf-8 -*-
# =====[تشخيص حي لنظام الكاميرا في بيئة اجتماع أكوان]=====
# المداخل: تطبيق أكوان على http://localhost:81 + كاميرا وهمية كروميوم
# المخرجات: تقارير JSON بحالة المسارات وعناصر الفيديو + لقطات + سجل الكونسول
# الغرض: التحقق من دورة الكاميرا كاملة: getUserMedia → track → srcObject → إطارات
# ========
import json
import sys
import time
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path('/home/z/my-project')
OUT = ROOT / 'tool-results' / 'cam-diag'
OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://localhost:81'
ROOM = 'cmwf55hda0000lrmcknk4iiu7'

console_msgs: list[str] = []


def dump_media_state(page, label: str) -> dict:
    """فحص شامل لحالة الوسائط داخل الصفحة — من الـ DOM مباشرة"""
    report = page.evaluate("""() => {
      const videos = [...document.querySelectorAll('video')].map((v, i) => {
        const st = v.srcObject ? v.srcObject.getTracks().map(t => ({
          kind: t.kind, ready: t.readyState, enabled: t.enabled, muted: t.muted, id: t.id.slice(0,8),
          settings: (() => { try { const s = t.getSettings(); return { w: s.width, h: s.height, fps: s.frameRate }; } catch { return null; } })(),
        })) : null
        const r = v.getBoundingClientRect()
        return {
          i, hasSrc: !!v.srcObject, tracks: st,
          videoW: v.videoWidth, videoH: v.videoHeight,
          ready: v.readyState, paused: v.paused, mutedEl: v.muted,
          hiddenByClass: v.className.includes('hidden'),
          visible: r.width > 0 && r.height > 0,
          size: Math.round(r.width) + 'x' + Math.round(r.height),
          testid: v.closest('[data-testid]')?.getAttribute('data-testid') ?? null,
          parentTile: v.closest('[data-testid="tile-local"]') ? 'LOCAL-TILE' : (v.closest('[data-testid^="tile-"]')?.getAttribute('data-testid') ?? 'other'),
        }
      })
      const audios = [...document.querySelectorAll('audio')].length
      const camBtn = document.querySelector('[data-testid="ctl-cam"]')
      const micBtn = document.querySelector('[data-testid="ctl-mic"]')
      const cls = (el) => el ? el.className : null
      const alerts = [...document.querySelectorAll('[role="alert"]')].map(a => a.textContent.slice(0, 160))
      const localTile = document.querySelector('[data-testid="tile-local"]')
      const camOnPill = document.querySelector('[data-testid="tile-cam-on"]')
      return { videos, audios,
        camBtnClass: cls(camBtn), camBtnAria: camBtn?.getAttribute('aria-pressed'),
        micBtnClass: cls(micBtn),
        alerts, localTileExists: !!localTile, camOnPill: !!camOnPill }
    }""")
    report['label'] = label
    report['url'] = page.url
    return report


def main() -> int:
    with sync_playwright() as p:
        browser = p.chromium.launch(args=[
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
        ])
        ctx = browser.new_context(viewport={'width': 1600, 'height': 950})
        ctx.grant_permissions(['camera', 'microphone'], origin=BASE)
        page = ctx.new_page()
        page.on('console', lambda m: console_msgs.append(f'[{m.type}] {m.text[:220]}'))
        page.on('pageerror', lambda e: console_msgs.append(f'[PAGEERROR] {str(e)[:220]}'))

        # الدخول
        page.goto(BASE, wait_until='networkidle', timeout=60000)
        page.wait_for_timeout(1500)
        page.get_by_label('البريد الإلكتروني').fill('author@akwan.sa')
        page.get_by_label('كلمة المرور').fill('akwan1234')
        page.get_by_role('button', name='دخول', exact=True).click()
        page.wait_for_timeout(3200)

        # الغرف → غرفي → دخول الغرفة
        page.get_by_role('button', name='ورشات وغرف جماعية').first.click()
        page.wait_for_timeout(3800)
        page.get_by_role('tab', name='غرفي').first.click(timeout=8000)
        page.wait_for_timeout(2200)
        btn = page.locator(f'[data-testid="mine-enter-{ROOM}"]').first
        btn.scroll_into_view_if_needed(timeout=8000)
        btn.click(timeout=6000)
        page.locator('[data-testid="call-control-bar"]').wait_for(timeout=25000)
        page.wait_for_timeout(6000)  # مهلة بوت التجربة والاستقرار

        r1 = dump_media_state(page, 'بعد الدخول مباشرة (كاميرا مطلوبة من التفضيلات)')
        page.screenshot(path=str(OUT / 'diag-1-initial.png'))

        # فحص أعمق: حالة أزرار الحالة من الكونسول عبر فحص DOM فقط
        # جرّب إيقاف الكاميرا ثم تشغيلها من زر التحكم — دورة كاملة
        page.locator('[data-testid="ctl-cam"]').click()
        page.wait_for_timeout(2500)
        r2 = dump_media_state(page, 'بعد إيقاف الكاميرا')
        page.screenshot(path=str(OUT / 'diag-2-cam-off.png'))

        page.locator('[data-testid="ctl-cam"]').click()
        page.wait_for_timeout(3000)
        r3 = dump_media_state(page, 'بعد إعادة تشغيل الكاميرا')
        page.screenshot(path=str(OUT / 'diag-3-cam-on.png'))

        results = [r1, r2, r3]
        (OUT / 'diag-report.json').write_text(json.dumps(results, ensure_ascii=False, indent=1), encoding='utf-8')
        (OUT / 'diag-console.log').write_text('\n'.join(console_msgs[-80:]), encoding='utf-8')

        # ملخص قصير
        for r in results:
            print(f"\n=== {r['label']} ===")
            for v in r['videos']:
                if v['hasSrc']:
                    print(f"  video[{v['i']}] tile={v['parentTile']} src=OK {v['size']} videoW={v['videoW']} ready={v['ready']} paused={v['paused']} visible={v['visible']} hidden={v['hiddenByClass']}")
                    for t in v['tracks']:
                        print(f"     track {t['kind']}: ready={t['ready']} enabled={t['enabled']} muted={t['muted']} settings={t['settings']}")
            print(f"  camBtn aria-pressed={r['camBtnAria']} alerts={len(r['alerts'])}")
            for a in r['alerts'][:3]:
                print(f"  alert: {a[:120]}")
        browser.close()
    print('\nconsole tail:')
    for m in console_msgs[-15:]:
        print(' ', m)
    return 0


if __name__ == '__main__':
    sys.exit(main())
