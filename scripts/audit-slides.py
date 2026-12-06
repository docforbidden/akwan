# -*- coding: utf-8 -*-
# =====[تدقيق الشرائح — كشف التصاق الكلمات في حاويات flex — أكوان
# المداخل: مجلدات الشرائح الأربعة HTML
# المخرجات: تقرير بالعناصر التي حاويتها flex/grid وعناصرها المباشرة نص + عنصر معاً
#           (حيث تُهمل الفراغات النصية فتلتصق الكلمات مثل: عربيRTLكامل)
# ========
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path('/home/z/my-project')
DECKS = [('slides', 14), ('slides-pm', 12), ('slides-marketing', 12), ('slides-budget', 12)]

JS = """
() => {
  const issues = [];
  document.querySelectorAll('.slide *').forEach(el => {
    const d = getComputedStyle(el).display;
    if (d !== 'flex' && d !== 'grid' && d !== 'inline-flex' && d !== 'inline-grid') return;
    // البحث فقط عما لا يملأه gap: التصاق حقيقي حين تكون الفجوة صفرية
    const gap = getComputedStyle(el).columnGap;
    const gapPx = parseFloat(gap) || 0;
    let hasText = false, hasElem = false, sample = '';
    el.childNodes.forEach(n => {
      if (n.nodeType === 3 && n.textContent.trim()) { hasText = true; sample += n.textContent.trim() + ' | '; }
      if (n.nodeType === 1) hasElem = true;
    });
    if (hasText && hasElem && gapPx < 4) issues.push({ tag: el.tagName + '.' + (el.className || ''), text: sample.slice(0, 80), gap: gap });
  });
  return issues;
}
"""

found = 0
with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 1280, 'height': 720})
    for deck, total in DECKS:
        for i in range(1, total + 1):
            src = ROOT / 'download' / deck / f'slide_{i:02d}.html'
            if not src.exists():
                continue
            page.goto(src.as_uri(), wait_until='networkidle', timeout=45000)
            page.wait_for_timeout(200)
            issues = page.evaluate(JS)
            for it in issues:
                found += 1
                print(f'[{deck}/slide_{i:02d}] {it["tag"]} => {it["text"]}')
    browser.close()

print(f'المجموع: {found} موضع محتمل')
