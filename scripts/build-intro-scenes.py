# -*- coding: utf-8 -*-
# =====[توليد مشاهد الفيديو التعريفي — أكوان — النسخة الفضائية v3
# المداخل: لقطات المنصة الحقيقية في intro-src/shots/
# المخرجات: intro-src/scenes/scene-N.html — ثمانية مشاهد 1920x1080
# ما الجديد في هذه النسخة:
#   1) مشهد تسجيل الدخول في البداية (بوابة أكوان) كما طلب المالك
#   2) خلفية فضاء حقيقية: سديم عميق + نجوم كثيرة متلألئة + كوكب ذهبي حلقي كبير + قمر + مذنّب
#      بدل التدرج الأخضر المسطح القديم
#   3) حركة حية: CSS animations (وميض نجوم + انجراف كواكب + نبض زر الدخول)
#      تُلتقط لاحقاً كإطارات متتالية في render_intro.py
# لماذا HTML؟ نفس مبدأ العروض الرسمية: تشكيل عربي سليم وشدّة صحيحة فوق الواو
# وRTL كامل، ثم تُصيَّر عبر Chromium إلى إطارات وتركَّب بffmpeg.
# خط الإنتاج: build-intro-scenes.py ← render_intro.py ← assemble-intro.py (ffmpeg + أصوات تنقل)
# ========
from pathlib import Path

ROOT = Path('/home/z/my-project')
OUT = ROOT / 'intro-src' / 'scenes'
OUT.mkdir(parents=True, exist_ok=True)

# القالب الموحد — الفضاء العميق: أسود زمردي + سديم + نجوم متلألئة + كواكب منجرفة
TEMPLATE = """<!DOCTYPE html>
<html lang="ar" dir="rtl">
<head>
<meta charset="UTF-8">
<style>
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body {
    width: 1920px; height: 1080px; overflow: hidden; position: relative;
    background:
      radial-gradient(1500px 950px at 76% 8%, rgba(16, 185, 129, .13), transparent 62%),
      radial-gradient(1100px 780px at 10% 92%, rgba(217, 119, 6, .12), transparent 58%),
      radial-gradient(900px 620px at 45% 45%, rgba(3, 34, 26, .55), transparent 72%),
      linear-gradient(158deg, #010806 0%, #021410 46%, #010a07 100%);
    font-family: 'Cairo','Tajawal','Noto Kufi Arabic','Segoe UI',Tahoma,sans-serif;
    color: #ecfdf5;
  }
  /* النجوم: حقل كثيف وميضه حي عبر تأخيرات سالبة عشوائية */
  .stars { position: absolute; inset: 0; }
  .stars i { position: absolute; border-radius: 50%; background: #fff; }
  .stars i.g { box-shadow: 0 0 8px 2px rgba(255,255,255,.45); }
  .stars i.gold { background: #fcd34d; box-shadow: 0 0 9px 2px rgba(252,211,77,.5); }
  @keyframes twinkle { 0%,100% { opacity: var(--o); } 50% { opacity: calc(var(--o) * .22); } }
  .stars i { animation: twinkle 2.9s ease-in-out infinite; }

  /* الكواكب الصغيرة الطافية — انجراف بطيء ناعم */
  @keyframes drift { from { transform: translateY(0px); } to { transform: translateY(var(--dy, -16px)); } }
  .float { animation: drift 4.6s linear infinite alternate; }

  /* الكوكب الحلقي الكبير — بطل المشهد */
  .gas { position: absolute; border-radius: 50%; }
  .gas .ball {
    position: absolute; inset: 0; border-radius: 50%;
    background:
      radial-gradient(circle at 33% 27%, rgba(254, 243, 199, .95), rgba(252, 211, 77, .80) 26%, rgba(217, 119, 6, .62) 48%, rgba(124, 45, 18, .55) 72%, rgba(26, 10, 3, .95) 100%);
    box-shadow: inset -60px -70px 140px rgba(0,0,0,.78), 0 0 120px rgba(251,191,36,.16);
  }
  .gas .bands {
    position: absolute; inset: 0; border-radius: 50%; opacity: .30; mix-blend-mode: multiply;
    background: repeating-linear-gradient(8deg, transparent 0 34px, rgba(120,53,15,.55) 34px 52px, transparent 52px 74px, rgba(254,243,199,.4) 74px 88px);
  }
  /* حلقة الكوكب: نصف خلفي خلف الكرة + نصف أمامي فوقها لإيحاء العبور */
  .ringback, .ringfront {
    position: absolute; border: 10px solid rgba(252, 211, 77, .34);
    border-radius: 50%; transform: rotate(-16deg) rotateX(74deg);
  }
  .ringfront { border-color: rgba(252, 211, 77, .5); }

  /* قمر صغير زمردي بحفر */
  .moon {
    position: absolute; border-radius: 50%;
    background:
      radial-gradient(circle at 62% 30%, rgba(6, 40, 32, .0) 0 18%, rgba(0,0,0,.35) 19% 24%, transparent 25%),
      radial-gradient(circle at 34% 62%, rgba(0,0,0,.3) 0 14%, transparent 15%),
      radial-gradient(circle at 30% 28%, rgba(110, 231, 183, .5), rgba(6, 78, 59, .85) 55%, rgba(1, 20, 15, .98) 100%);
    box-shadow: inset -14px -18px 40px rgba(0,0,0,.7), 0 0 40px rgba(16,185,129,.10);
  }

  /* مذنّب: خط توهج مائل برأس لامع */
  .comet {
    position: absolute; height: 3px; border-radius: 999px;
    background: linear-gradient(270deg, rgba(255,255,255,.95), rgba(252,211,77,.5) 40%, transparent 95%);
    box-shadow: 0 0 18px rgba(255,255,255,.35);
  }
  .comet::after {
    content: ''; position: absolute; left: -7px; top: -7px; width: 17px; height: 17px; border-radius: 50%;
    background: radial-gradient(circle, #fff 0 18%, rgba(252,211,77,.55) 45%, transparent 72%);
  }

  .brand-chip {
    position: absolute; bottom: 44px; inset-inline-start: 64px;
    display: flex; align-items: center; gap: 14px;
  }
  .brand-chip .logo {
    width: 64px; height: 64px; border-radius: 18px; display: grid; place-items: center;
    background: linear-gradient(145deg, #fbbf24, #d97706); color: #022c22;
    font-size: 34px; font-weight: 800;
    box-shadow: 0 0 34px rgba(251,191,36,.35);
  }
  .brand-chip .t b { font-size: 26px; font-weight: 800; display: block; color: #fcd34d; }
  .brand-chip .t span { font-size: 15px; letter-spacing: 3px; color: rgba(236, 253, 245, .55); font-weight: 600; }
  .badge {
    display: inline-flex; align-items: center; gap: 12px;
    padding: 10px 26px; border-radius: 999px;
    border: 1px solid rgba(251, 191, 36, .45); background: rgba(251, 191, 36, .10);
    color: #fcd34d; font-size: 24px; font-weight: 700;
  }
  h1 { font-size: 150px; font-weight: 800; line-height: 1.25; color: #fcd34d;
       text-shadow: 0 10px 40px rgba(217, 119, 6, .35); }
  h2 { font-size: 72px; font-weight: 800; line-height: 1.35; color: #fcd34d; }
  p.lead { font-size: 34px; font-weight: 700; line-height: 1.8; color: #ecfdf5; }
  p.dim  { font-size: 26px; font-weight: 600; line-height: 1.8; color: rgba(236, 253, 245, .72); }
  .shots-frame {
    background: rgba(2, 20, 15, .82); border: 1px solid rgba(251, 191, 36, .35); border-radius: 24px;
    padding: 10px; box-shadow: 0 40px 90px rgba(0, 0, 0, .65), 0 0 60px rgba(16, 185, 129, .08), 0 0 0 1px rgba(255, 255, 255, .04);
  }
  .shots-frame img { width: 100%; display: block; border-radius: 16px; }
  .bullets li { list-style: none; display: flex; gap: 16px; align-items: flex-start;
    font-size: 29px; font-weight: 700; line-height: 1.65; color: #ecfdf5; margin-bottom: 26px; }
  .bullets .dot {
    flex: none; margin-top: 12px; width: 16px; height: 16px; border-radius: 50%;
    background: #fbbf24; box-shadow: 0 0 18px rgba(251, 191, 36, .65);
  }
  .num { font-variant-numeric: tabular-nums; }
  /* بطاقة زجاجية للنوافذ (تسجيل الدخول) */
  .glass {
    background: linear-gradient(160deg, rgba(6, 46, 36, .88), rgba(2, 24, 18, .92));
    border: 1px solid rgba(251, 191, 36, .38); border-radius: 28px;
    box-shadow: 0 50px 120px rgba(0,0,0,.6), 0 0 80px rgba(16,185,129,.10);
    backdrop-filter: blur(6px);
  }
  .field {
    display: flex; align-items: center; justify-content: space-between; gap: 18px;
    background: rgba(1, 14, 11, .75); border: 1px solid rgba(251, 191, 36, .22);
    border-radius: 14px; padding: 20px 24px; font-size: 24px; font-weight: 700;
  }
  .field label { color: rgba(236, 253, 245, .62); font-size: 20px; font-weight: 600; }
  .field .val { color: #ecfdf5; }
  .btn-gold {
    background: linear-gradient(145deg, #fbbf24, #d97706); color: #022c22;
    border-radius: 16px; padding: 22px 30px; font-size: 26px; font-weight: 800;
    text-align: center; box-shadow: 0 14px 44px rgba(217, 119, 6, .4);
  }
  @keyframes pulse { 0%,100% { transform: scale(1); box-shadow: 0 14px 44px rgba(217,119,6,.4); }
                     50% { transform: scale(1.035); box-shadow: 0 18px 60px rgba(217,119,6,.6); } }
  .btn-gold { animation: pulse 2.2s ease-in-out infinite; }
</style>
</head>
<body>
  <div class="stars">{stars}</div>
  {content}
  <div class="brand-chip">
    <div class="logo">ك</div>
    <div class="t"><b>أكوان</b><span>AKWAN PUBLISHING STUDIO</span></div>
  </div>
</body>
</html>
"""

def stars(n=170):
    import random
    random.seed(20261119)
    out = []
    for i in range(n):
        x = random.randint(1, 99); y = random.randint(1, 97)
        s = random.choice([1, 1, 1, 2, 2, 3])
        o = round(random.uniform(0.18, 0.85), 2)
        cls = ''
        if random.random() < 0.12: cls = 'gold'
        elif random.random() < 0.22: cls = 'g'
        d = round(random.uniform(-2.9, 0.0), 2)  # تأخير سالب: حالات وميض مختلفة لحظة الالتقاط
        out.append(f'<i class="{cls}" style="left:{x}%;top:{y}%;width:{s}px;height:{s}px;--o:{o};animation-delay:{d}s"></i>')
    return ''.join(out)

def scene(c):
    # استبدال يدوي بدل format — أقواس CSS داخل القالب تُفسَّر كعناصر تنسيق خطأً
    return TEMPLATE.replace('{stars}', stars()).replace('{content}', c)

def gas_planet(x, y, size, ring_w, ring_h, dy='-18px', extra_style=''):
    # كوكب ذهبي حلقي: نصف الحلقة خلف الكرة ثم الكرة ثم النصف الأمامي
    rx = x + (size - ring_w) / 2
    ry = y + (size - ring_h) / 2
    return f"""
  <div class="float" style="--dy:{dy};">
    <div class="ringback" style="left:{rx}px; top:{ry}px; width:{ring_w}px; height:{ring_h}px;"></div>
    <div class="gas" style="left:{x}px; top:{y}px; width:{size}px; height:{size}px; {extra_style}">
      <div class="bands"></div><div class="ball"></div>
    </div>
    <div class="ringfront" style="left:{rx}px; top:{ry}px; width:{ring_w}px; height:{ring_h}px; clip-path: inset(50% 0 0 0);"></div>
  </div>"""

SCENES = []

# ===== المشهد 1: بوابة تسجيل الدخول — بداية الرحلة كما طلب المالك =====
SCENES.append(scene(gas_planet(1380, 120, 380, 640, 300, dy='-14px') + """
  <div class="moon float" style="--dy:-10px; left:220px; top:120px; width:96px; height:96px;"></div>
  <div class="comet" style="left:8%; top:16%; width:420px; transform: rotate(-14deg);"></div>
  <div style="position:absolute; inset:0; display:flex; align-items:center; justify-content:center; gap:90px; padding:0 140px;">
    <div class="glass" style="width:640px; padding:44px 48px; display:flex; flex-direction:column; gap:22px;">
      <div style="display:flex; align-items:center; gap:16px;">
        <div style="width:58px; height:58px; border-radius:16px; display:grid; place-items:center; background:linear-gradient(145deg,#fbbf24,#d97706); color:#022c22; font-size:30px; font-weight:800; box-shadow:0 0 30px rgba(251,191,36,.4);">ك</div>
        <div><div style="font-size:30px; font-weight:800; color:#fcd34d;">تسجيل الدخول</div>
        <div style="font-size:18px; font-weight:600; color:rgba(236,253,245,.6);">بوابة منصة أكوان للنشر الرقمي</div></div>
      </div>
      <div class="field"><label>البريد الإلكتروني</label><span class="val" dir="ltr">author@akwan.sa</span></div>
      <div class="field"><label>كلمة المرور</label><span class="val" dir="ltr">••••••••</span></div>
      <div class="btn-gold">دخول الباحث الأول</div>
      <div style="font-size:18px; font-weight:600; color:rgba(252,211,77,.85); text-align:center;">دخول تجريبي تلقائي — أول باحث: د. سلمى العبدالله</div>
    </div>
    <div style="max-width:520px; display:flex; flex-direction:column; gap:26px;">
      <span class="badge"><span>الرحلة تبدأ من البوابة</span></span>
      <h2 style="font-size:58px;">أهلاً بك في أكوان</h2>
      <p class="lead">جلسة واحدة تفتح الاستديو والمحرر والغرف والماركت والمحفظة</p>
      <p class="dim">بيئة تجريبية محلية — لا تُرسل بياناتك خارج جهازك، ويمكنك تغيير الحساب من الإعدادات</p>
    </div>
  </div>
"""))

# ===== المشهد 2: الغلاف =====
SCENES.append(scene(gas_planet(120, 160, 470, 800, 340, dy='-20px') + """
  <div class="moon float" style="--dy:-12px; right:200px; top:140px; width:110px; height:110px;"></div>
  <div class="moon" style="right:430px; top:90px; width:44px; height:44px;"></div>
  <div class="comet" style="right:12%; top:20%; width:380px; transform: rotate(12deg);"></div>
  <div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; gap:30px;">
    <span class="badge"><span>منصة النشر الرقمي العربي</span></span>
    <h1>أكوان</h1>
    <p class="lead" style="max-width:1100px;">من الفكرة إلى الكتاب… إلى الأرباح</p>
    <p class="dim">تأليف وإخراج وورشات حية ومكالمات ومتجر وحقوق ومحفظة — كل رحلة الكتاب في منصة واحدة</p>
    <p class="dim" style="color: rgba(252, 211, 77, .8);">أكوان — بالشدّة فوق الواو</p>
  </div>
"""))

# ===== المشهد 3: وحدات المنتج الست =====
MODULES = [
    ('01', 'استديو التأليف', 'مشاريع وإصدارات ومتعاونون وتنبيهات'),
    ('02', 'المحرر الذكي', 'وكيل أكوان للإكمال والتدقيق والتلخيص'),
    ('03', 'الورشات الجماعية', 'جلسة حية بمحرر ومصمم ومكالمة مدمجة'),
    ('04', 'الغرف والمكالمات', 'دردشة ومكالمات فيديو بتشفير وصلاحيات'),
    ('05', 'أكوان ماركت', 'متجر كتب مع حماية DRM وتقييمات'),
    ('06', 'الحقوق والمحفظة', 'أرباح موثقة وفواتير وسحوبات'),
]
cards = ''.join(
    f"""<div style="background: rgba(255,255,255,.06); border:1px solid rgba(251,191,36,.24); border-radius:22px; padding:30px 34px;">
      <div style="font-size:44px; font-weight:800; color:#fcd34d;" class="num">{n}</div>
      <div style="font-size:31px; font-weight:800; margin-top:6px;">{t}</div>
      <div style="font-size:22px; font-weight:600; color:rgba(236,253,245,.70); line-height:1.6; margin-top:6px;">{d}</div>
    </div>""" for n, t, d in MODULES)
SCENES.append(scene(gas_planet(1500, 700, 300, 480, 240, dy='-14px') + """
  <div class="moon float" style="--dy:-9px; left:130px; top:110px; width:84px; height:84px;"></div>
  <div class="comet" style="left:14%; top:24%; width:320px; transform: rotate(-10deg);"></div>
  <div style="position:absolute; inset:0; padding:100px 110px 130px;">
    <span class="badge"><span>منصة واحدة تعمل فعلاً</span></span>
    <h2 style="margin-top:22px;">ستة وحدات… رحلة كتاب واحدة</h2>
    <div style="display:grid; grid-template-columns:repeat(3,1fr); gap:26px; margin-top:44px;">{cards}</div>
  </div>
""".replace('{cards}', cards)))

# ===== المشاهد 4-7: لقطة حقيقية + نقاط =====
def feature(title, chip, bullets, shot, alt):
    lis = ''.join(f'<li><span class="dot"></span><span>{b}</span></li>' for b in bullets)
    return scene(gas_planet(40, 700, 260, 420, 210, dy='-13px') + f"""
  <div class="moon float" style="--dy:-10px; right:120px; top:100px; width:74px; height:74px;"></div>
  <div style="position:absolute; inset:0; padding:90px 110px 130px; display:flex; gap:70px; align-items:center;">
    <div style="flex:0 0 620px;">
      <span class="badge">{chip}</span>
      <h2 style="margin-top:20px; font-size:64px;">{title}</h2>
      <ul class="bullets" style="margin-top:36px;">{lis}</ul>
    </div>
    <div class="shots-frame" style="flex:1;">
      <img src="../shots/{shot}" alt="{alt}">
    </div>
  </div>
""")

SCENES.append(feature(
    'استديو التأليف والمحرر الذكي',
    '<span>الوحدتان 01 و02</span>',
    ['مشاريع وفصول وتنظيم كامل للعمل مع متعاونين ودعوات',
     'وكيل أكوان: إكمال وتدقيق وتلخيص وخطة فصول ونصوص غلاف',
     'شريط تنسيق عربي كامل: مقاسات ورق وخطوط وألوان',
     'تصدير PDF وEPUB وDOCX بضغطة واحدة'],
    'editor.png', 'لقطة حقيقية من محرر أكوان مع وكيل الذكاء'))
SCENES.append(feature(
    'الغرف والورشات — تعاون حي ومأمون',
    '<span>الوحدتان 03 و04</span>',
    ['مكالمات فيديو جماعية عبر WebRTC — حتى 8 مشاركين',
     'ورشات تنسيق وتأليف حية بتواقيع موثقة للقرارات',
     'تشفير مزدوج للمحادثات المغلقة ومنع التلصص على ما لم يُشترَ',
     'رقم PIN لكل باحث مفتاح الجهات والدعوات — وإخفاء الملف الشخصي عن غير المعتمدين'],
    'rooms.png', 'لقطة حقيقية من غرفة أكوان الموحدة'))
SCENES.append(feature(
    'أكوان ماركت — نُشر ويُبَع',
    '<span>الوحدة 05</span>',
    ['متجر كتب رقمية بتصنيفات وأكثر مبيعاً وتقييمات',
     'حماية DRM وتراخيص أجهزة لمنع التلصص على ما لم يُشترَ',
     'مكتبتي: مشترياتي وأجهزتي المرخصة في مكان واحد',
     'دعم عربي كامل: RTL وتشكيل سليم في الواجهة والبحث والتنقل'],
    'market.png', 'لقطة حقيقية من متجر أكوان ماركت'))
SCENES.append(feature(
    'الحقوق والمحفظة — أرباح موثقة',
    '<span>الوحدة 06</span>',
    ['نسب أرباح موثقة بالتواقيع ولوحة مركزية للأرباح',
     'فواتير تلقائية بضريبة القيمة المضافة 15٪',
     'طلبات سحوبات مرتبطة بحسابات محفوظة',
     'توزيع حقوق المتعاونين تلقائياً عند البيع'],
    'wallet.png', 'لقطة حقيقية من محفظة أكوان'))

# ===== المشهد 8: الختام =====
chips = ''.join(
    f'<span style="padding:14px 30px; border-radius:999px; border:1px solid rgba(251,191,36,.4); background:rgba(251,191,36,.08); font-size:26px; font-weight:700; color:#fcd34d;">{c}</span>'
    for c in ['عرض المنصة المتكامل', 'إدارة المشروع', 'خطة التسويق', 'الموازنة والأسهم'])
SCENES.append(scene(gas_planet(1220, 130, 420, 680, 320, dy='-18px') + """
  <div class="moon float" style="--dy:-11px; left:260px; top:620px; width:92px; height:92px;"></div>
  <div class="comet" style="left:10%; top:18%; width:400px; transform: rotate(-16deg);"></div>
  <div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; gap:28px;">
    <span class="badge"><span>أكوان جاهز للنشر</span></span>
    <h2 style="font-size:96px;">جاهز لتبدأ رحلة كتابك؟</h2>
    <p class="lead">ابدأ من الاستديو، وانشر في ماركت، وتابع أرباحك في المحفظة</p>
    <div style="display:flex; gap:18px; flex-wrap:wrap; justify-content:center; margin-top:10px;">{chips}</div>
    <p class="dim">أربعة عروض رسمية جاهزة للتحميل داخل المنصة — وكل شريحة تعمل بنظام النشر الموثق</p>
  </div>
""".replace('{chips}', chips)))

for i, html in enumerate(SCENES, 1):
    (OUT / f'scene-{i}.html').write_text(html, encoding='utf-8')
    print(f'scene-{i}.html OK')
print('اكتمل توليد المشاهد الثمانية — نسخة الفضاء v3')
