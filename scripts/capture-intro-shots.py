# -*- coding: utf-8 -*-
# =====[التقاط لقطات حقيقية من منصة أكوان لاستخدامها في الفيديو التعريفي
# المداخل: تطبيق أكوان يعمل على http://localhost:81
# المخرجات: intro-src/shots/{editor,market,rooms,wallet}.png بدقة 1920x1080
# الملاحظات: دخول تلقائي بأول باحث عند فتح الصفحة — تنتظر السكربت ظهوره قبل التقاط
# كل لقطة، وتعود للرئيسية بين اللقطات (القائمة السريعة موجودة في الرئيسية فقط).
# ========
from pathlib import Path
from playwright.sync_api import sync_playwright

ROOT = Path('/home/z/my-project')
OUT = ROOT / 'intro-src' / 'shots'
OUT.mkdir(parents=True, exist_ok=True)
BASE = 'http://localhost:81'

with sync_playwright() as p:
    browser = p.chromium.launch()
    page = browser.new_page(viewport={'width': 1920, 'height': 1080})
    page.goto(BASE, wait_until='networkidle', timeout=60000)
    # انتظار الدخول التلقائي — شارة اسم أول باحث في الترويسة
    page.wait_for_selector('text=د. سلمى العبدالله', timeout=30000)
    page.wait_for_timeout(1500)

    def go_home():
        page.get_by_role('button', name='العودة للرئيسية').first.click()
        page.wait_for_timeout(900)

    def shot(name):
        page.wait_for_timeout(1400)
        page.screenshot(path=str(OUT / f'{name}.png'))
        print(f'{name}.png OK')

    # ===== المحرر: من القائمة السريعة ثم فتح مشروع عربي واضح =====
    page.get_by_role('button', name='المحرر والإخراج').first.click()
    page.wait_for_timeout(2000)
    page.get_by_role('button', name='فتح مشروع دليل الباحث في النشر الرقمي').first.click()
    page.wait_for_timeout(2500)
    shot('editor')
    go_home()

    # ===== أكوان ماركت =====
    page.get_by_role('button', name='أكوان ماركت', exact=True).first.click()
    page.wait_for_timeout(2500)
    shot('market')
    go_home()

    # ===== الغرف الموحدة (دردشة ومكالمات وPIN) =====
    page.get_by_role('button', name='الغرف الموحدة والورشات').first.click()
    page.wait_for_timeout(3500)
    shot('rooms')
    go_home()

    # ===== محفظة الأرباح (زر جانبي دائم) =====
    page.get_by_role('button', name='محفظة الأرباح').first.click()
    page.wait_for_timeout(2500)
    shot('wallet')

    browser.close()

print('اكتمل التقاط اللقطات الأربع')
