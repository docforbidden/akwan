# -*- coding: utf-8 -*-
# =====[تركيب الفيديو التعريفي v5 — أكوان] — موسيقى ملحمية متصاعدة + أصوات تنقل
# المداخل: intro-src/segments/seg-N.mp4 (تُعاد استخدامها إن وُجدت، وإلا تُبنى من frames/)
# المخرجات: public/intro/akwan-intro-v5.mp4 + public/intro/poster-v5.png
# ما الجديد في v5: هوية «أكوان» بلا شدة في كل إطارات المشاهد واللقطات المدمجة
# الصوت في هذه النسخة:
#   1) موسيقى ملحمية متصاعدة مُخلَّقة ذرياً بالكامل (numpy) — سلم ري الصغير، 120 نبضة/دقيقة،
#      تتصاعد مع المشاهد الثمانية: درون غامض عند تسجيل الدخول ← نبض قلب ← أوستيناتو نغمي ←
#      طبول ونحاسيات ← كورال لامع ← تصعيد وriseر ← ضربة ختامية وكورد بطولي (ري الكبير add9)
#   2) صفير تنقل ناعم (whoosh) لحظة كل انتقال بين مشهد/عملية — فوق الموسيقى مع duck مؤقت
#   3) رنّة نجاح هادئة (chime) عند اكتمال تسجيل الدخول (نهاية المشهد الأول)
# لماذا التلحين الذري؟ لا ملفات موسيقية خارجية ولا حقوق ولا ثقل تنزيل — كل عينة تُصنَع هنا
# حصرياً، والتتصاعد مضمون بمِنحنى رئيسي (ESC) يرفع الكسب تدريجياً من 0.30 إلى 1.00
# ========
import math
import shutil
import subprocess
import wave
from pathlib import Path

import numpy as np

ROOT = Path('/home/z/my-project')
FRAMES = ROOT / 'intro-src' / 'frames'
SEGS = ROOT / 'intro-src' / 'segments'
SFX = ROOT / 'intro-src' / 'sfx'
PUBLIC = ROOT / 'public' / 'intro'
SEGS.mkdir(parents=True, exist_ok=True)
SFX.mkdir(parents=True, exist_ok=True)
PUBLIC.mkdir(parents=True, exist_ok=True)

DURATIONS = {1: 4.2, 2: 5.2, 3: 5.6, 4: 5.6, 5: 5.6, 6: 5.6, 7: 5.6, 8: 5.6}
FPS_IN = 12
FPS_OUT = 24
FADE = 0.32
SR = 44100
TOTAL = sum(DURATIONS.values())
STARTS: dict[int, float] = {}
_acc = 0.0
for _i in sorted(DURATIONS):
    STARTS[_i] = _acc
    _acc += DURATIONS[_i]
N = int(round(TOTAL * SR))
OUT_MP4 = PUBLIC / 'akwan-intro-v5.mp4'
POSTER = PUBLIC / 'poster-v5.png'

# ============ 1) أدوات التلحين الذري ============

def sec(x: float) -> int:
    """تحويل ثوانٍ إلى عدد عينات | مدخل: ثوانٍ | مخرج: عينات"""
    return int(round(x * SR))

def tone_stack(f0: float, dur: float, nharm: int = 10, rolloff: float = 2.2,
               attack: float = 0.01, decay: float = 0.0, hold: float | None = None,
               vib: float = 0.0) -> np.ndarray:
    """نغمة مجموع توافقيات (مكافئ ناعم للمنشار المرشَّح) مع هجوم وتلاشٍ واهتزاز صوتي
    المداخل: تردد أساس، المدة، عدد التوافقيات، انحدار السعة، الهجوم/التلاشٍ/بدء الإفلات، عمق الاهتزاز
    المخرج: مصفوفة عينات بتطبيع ذروة 1"""
    n = sec(dur)
    t = np.arange(n) / SR
    sig = np.zeros(n)
    for k in range(1, nharm + 1):
        fk = f0 * k
        if fk >= SR * 0.45:
            break
        ph = 2 * math.pi * fk * t
        if vib:
            ph = ph + vib * np.sin(2 * math.pi * 5.3 * t)
        sig += np.sin(ph) / k ** rolloff
    sig /= max(1e-9, float(np.abs(sig).max()))
    e = np.exp(-decay * t) if decay > 0 else np.ones(n)
    a = sec(attack)
    if a > 0:
        e[:a] *= np.linspace(0.0, 1.0, a)
    if hold is not None:
        r = sec(hold)
        if 0 < r < n:
            e[r:] *= np.linspace(1.0, 0.0, n - r)
    e[-sec(0.008):] *= np.linspace(1.0, 0.0, sec(0.008))  # إفلات 8ms يمنع النقرات
    return sig * e

def pluck(f0: float, dur: float = 0.30) -> np.ndarray:
    """نوتة أوستيناتو منثورة: هجوم فوري وتلاشٍ سريع"""
    return tone_stack(f0, dur, nharm=9, rolloff=2.4, attack=0.004, decay=7.5)

def kick_hit() -> np.ndarray:
    """ضربة كيك: مسح ترددي 162→42 هرتز مع نقرة قصيرة"""
    n = sec(0.40)
    t = np.arange(n) / SR
    f = 42.0 + 120.0 * np.exp(-t * 22.0)
    body = np.sin(2 * math.pi * np.cumsum(f) / SR) * np.exp(-t * 11.0)
    na = sec(0.01)
    rng = np.random.default_rng(7)
    click = rng.uniform(-1, 1, na) * np.exp(-np.arange(na) / (SR * 0.004)) * 0.35
    body[:na] += click
    return body

def noise_burst(dur: float, decay: float, bright: float = 0.9) -> np.ndarray:
    """دفعة ضجيج مُفتَّح الطيف بغلاف تلاشٍ أُسّي — للسنير والقبعات والكراش"""
    n = sec(dur)
    rng = np.random.default_rng(int(dur * 1000) + int(decay * 10))
    x = rng.uniform(-1, 1, n)
    x = np.diff(x, prepend=0.0) * bright + x * (1.0 - bright)
    return x * np.exp(-np.arange(n) / SR * decay)

def snare_hit() -> np.ndarray:
    """سنير: ضجيج مفتّح + جسم نغمي 196 هرتز"""
    n = sec(0.22)
    t = np.arange(n) / SR
    x = noise_burst(0.22, 15.0, 0.9)
    b = np.sin(2 * math.pi * 196.0 * t) * np.exp(-t * 28.0) * 0.7
    return x + b

def timpani(f0: float) -> np.ndarray:
    """تيمباني: انزلاق ترددي هابط + توافقيات + هجوم ضجيجي — بطولة منخفضة"""
    n = sec(2.2)
    t = np.arange(n) / SR
    f = f0 + (f0 * 0.12) * np.exp(-t / 0.03)
    ph = 2 * math.pi * np.cumsum(f) / SR
    body = (np.sin(ph) + 0.5 * np.sin(2 * ph) + 0.22 * np.sin(3 * ph)) * np.exp(-t * 2.6)
    na = noise_burst(0.03, 90.0, 1.0)
    body[: na.size] += na * 0.5
    return body

def riser(dur: float) -> np.ndarray:
    """مُصعِّد: ضجيج متصاعد + مسح نغمي 180→920 هرتز — توتر قبل الذروة"""
    n = sec(dur)
    t = np.arange(n) / SR
    rng = np.random.default_rng(99)
    x = np.diff(rng.uniform(-1, 1, n), prepend=0.0)
    e = (t / dur) ** 2.2
    f = 180.0 * (920.0 / 180.0) ** (t / dur)
    ph = 2 * math.pi * np.cumsum(f) / SR
    return 0.8 * x * e + 0.45 * np.sin(ph) * e

def add_at(bufL: np.ndarray, bufR: np.ndarray, sig: np.ndarray, t0: float,
           vol: float, pan: float = 0.0) -> None:
    """إضافة إشارة أحادية إلى المسرى الاستيريو في موضع زمني مع توزيع جانبي
    المداخل: مسارا L/R، الإشارة، اللحظة، الحجم، التوزيع [-1 يسار .. +1 يمين]"""
    i0 = sec(max(0.0, t0))
    if i0 >= N or vol <= 0:
        return
    m = min(sig.size, N - i0)
    gL = math.cos((pan + 1) * math.pi / 4)
    gR = math.sin((pan + 1) * math.pi / 4)
    bufL[i0:i0 + m] += sig[:m] * vol * gL
    bufR[i0:i0 + m] += sig[:m] * vol * gR

# ============ 2) جدول التآلفات — ري الصغير → درجة الدومينانت → ري الكبير ============
# (البداية، تردد الباس، نغمات الباد، نغمات النحاسيات، حجم الباد، حجم النحاس، حجم الباس)

CHORDS: list[tuple[float, float, tuple[float, ...], tuple[float, ...], float, float, float]] = [
    (9.4,  73.42, (146.83, 174.61, 220.00), (293.66, 349.23, 440.00), 0.10, 0.00, 0.10),  # Dm
    (12.9, 58.27, (116.54, 146.83, 174.61), (233.08, 293.66, 349.23), 0.11, 0.00, 0.11),  # Bb
    (16.4, 87.31, (174.61, 220.00, 261.63), (349.23, 440.00, 523.25), 0.12, 0.12, 0.14),  # F
    (19.9, 65.41, (130.81, 164.81, 196.00), (261.63, 329.63, 392.00), 0.13, 0.14, 0.16),  # C
    (23.4, 73.42, (146.83, 174.61, 220.00), (293.66, 349.23, 440.00), 0.14, 0.16, 0.17),  # Dm
    (26.9, 58.27, (116.54, 146.83, 174.61), (233.08, 293.66, 349.23), 0.15, 0.18, 0.19),  # Bb
    (30.4, 87.31, (174.61, 220.00, 261.63), (349.23, 440.00, 523.25), 0.16, 0.20, 0.21),  # F
    (33.9, 55.00, (220.00, 277.18, 329.63), (440.00, 554.37, 659.26), 0.18, 0.24, 0.23),  # A — توتر الدومينانت
]

musicL = np.zeros(N)
musicR = np.zeros(N)

# ============ 3) الطبقات — تُبنى كلها في مسارين استيريو ============

# 3-أ) الدرون الغامض: ري2 + لا2 + ساب ري1 — من الصفر إلى الذروة الختامية
nD = sec(37.4)
tD = np.arange(nD) / SR
lfo = 1.0 + 0.12 * np.sin(2 * math.pi * 0.13 * tD)
edgesD = np.minimum(1.0, tD / 1.4) * np.minimum(1.0, np.maximum(0.0, (37.4 - tD) / 2.0))
drone = (
    tone_stack(73.42, 37.4, nharm=7, rolloff=2.0, attack=1.2) * 0.15
    + tone_stack(110.00, 37.4, nharm=5, rolloff=2.4, attack=1.6) * 0.08
    + np.sin(2 * math.pi * 36.71 * tD) * 0.07
) * lfo * edgesD
musicL[: drone.size] += drone
musicR[: drone.size] += drone

# 3-ب) الباد والنحاسيات والباس لكل تآلف
det = 2 ** (1.7 / 1200.0)  # انحراف سنتي لاتساع الاستيريو
for c0, bassf, pad_t, bras_t, pv_, bv_, bsv_ in CHORDS:
    for f in pad_t:  # باد متسع: نسختان منحرفتان يساراً ويميناً
        add_at(musicL, musicR, tone_stack(f / det, 3.5, nharm=10, rolloff=2.6, attack=1.0, hold=3.1), c0, pv_, pan=-0.35)
        add_at(musicL, musicR, tone_stack(f * det, 3.5, nharm=10, rolloff=2.6, attack=1.0, hold=3.1), c0, pv_, pan=+0.35)
    if bv_ > 0:  # النحاسيات تدخل من المشهد الرابع — نصف أوكتاف أعلى مع هجوم أبطأ
        for f in bras_t:
            add_at(musicL, musicR, tone_stack(f, 3.5, nharm=14, rolloff=1.5, attack=0.75, hold=3.2), c0, bv_, pan=-0.15)
            add_at(musicL, musicR, tone_stack(f * det, 3.5, nharm=14, rolloff=1.5, attack=0.75, hold=3.2), c0, bv_, pan=+0.15)
    add_at(musicL, musicR, tone_stack(bassf, 3.5, nharm=6, rolloff=1.7, attack=0.03, hold=3.2), c0, bsv_)

# 3-ج) الأوستيناتو النغمي: ثمانيات متتابعة على نمط الجذر-الخامسة-الأوكتاف
def ost_vol(t: float) -> float:
    if t < 15.0: return 0.10
    if t < 20.6: return 0.12
    if t < 26.2: return 0.13
    if t < 31.8: return 0.15
    return 0.16

PATTERN = (0, 7, 12, 7, 0, 7, 12, 7)
for oi, t0 in enumerate(np.arange(9.4, 37.15, 0.25)):
    ci = max(i for i, c in enumerate(CHORDS) if c[0] <= t0)
    base = CHORDS[ci][1] * 4.0
    f = base * 2 ** (PATTERN[oi % 8] / 12.0)
    v = ost_vol(t0)
    add_at(musicL, musicR, pluck(f), t0, v, pan=0.42 if oi % 2 == 0 else -0.42)
    if t0 >= 20.6:  # مضاعفة أوكتاف من مشهد الغرف — سماكة الذروة
        add_at(musicL, musicR, pluck(f * 2.0, 0.26), t0, v * 0.45, pan=-0.42 if oi % 2 == 0 else 0.42)

# 3-د) الطبول: نبض قلب خفيف ثم كيك على كل نبضة، سنير على النبضتين 2 و4، قبعات ثمانيات
for t0 in np.arange(4.2, 9.3, 1.0):
    add_at(musicL, musicR, kick_hit(), t0, 0.15)
def kick_vol(t: float) -> float:
    if t < 15.0: return 0.20
    if t < 20.6: return 0.24
    if t < 26.2: return 0.26
    if t < 31.8: return 0.28
    return 0.30
for t0 in np.arange(9.4, 37.15, 0.5):
    add_at(musicL, musicR, kick_hit(), t0, kick_vol(t0))
def snare_vol(t: float) -> float:
    if t < 20.6: return 0.10
    if t < 26.2: return 0.12
    if t < 31.8: return 0.14
    return 0.16
for t0 in np.arange(15.5, 37.0, 1.0):
    add_at(musicL, musicR, snare_hit(), t0, snare_vol(t0))
for hi, t0 in enumerate(np.arange(26.2, 37.3, 0.25)):
    add_at(musicL, musicR, noise_burst(0.05, 70.0, 1.0), t0, 0.045, pan=0.25 if hi % 2 else -0.25)

# 3-هـ) التيمباني: قوّة عند بدايات المشاهد وتغيرات التآلف، ثم دحرجة تصعيد قبل الذروة
for s in (2, 3, 4, 5, 6, 7):
    add_at(musicL, musicR, timpani(73.42), STARTS[s], 0.20)
for c in CHORDS[4:]:
    add_at(musicL, musicR, timpani(c[1]), c[0], 0.24)
for tj, t0 in enumerate(np.arange(35.8, 37.3, 0.25)):
    add_at(musicL, musicR, timpani(58.27 if tj % 2 else 73.42), t0, 0.08 + 0.22 * tj / 5.0)

# 3-و) الكورال اللامع: توافقيات عالية متهدجة تطفو من مشهد الغرف
for f in (587.33, 880.00, 1174.66):
    add_at(musicL, musicR, tone_stack(f, 16.6, nharm=4, rolloff=1.6, attack=2.0, vib=0.5, hold=15.2), 20.6, 0.045, pan=+0.5)
    add_at(musicL, musicR, tone_stack(f * det, 16.6, nharm=4, rolloff=1.6, attack=2.0, vib=0.5, hold=15.2), 20.6, 0.045, pan=-0.5)

# 3-ز) المُصعِّد الأخير + الضربة الختامية البطولية (ري الكبير add9)
add_at(musicL, musicR, riser(2.5), 34.9, 0.30)
tI = np.arange(sec(3.0)) / SR
boom = np.sin(2 * math.pi * 36.71 * tI * (1.0 + 0.02 * np.exp(-tI * 3.0))) * np.exp(-tI * 1.5)
add_at(musicL, musicR, boom, 37.4, 0.90)
add_at(musicL, musicR, noise_burst(1.6, 5.5, 0.85), 37.4, 0.35)
add_at(musicL, musicR, tone_stack(73.42, 2.0, nharm=6, rolloff=1.8, attack=0.01, decay=2.2), 37.4, 0.50)
FINALE = ((146.83, -0.30), (185.00, +0.30), (220.00, -0.20), (293.66, +0.20), (329.63, +0.35))
for f, p in FINALE:
    add_at(musicL, musicR, tone_stack(f, 5.4, nharm=12, rolloff=2.6, attack=0.7, hold=3.6), 37.45, 0.16, pan=p)
for f in (587.33, 739.99, 880.00):  # بريق الكورال فوق الكورد الختامي
    add_at(musicL, musicR, tone_stack(f, 5.0, nharm=4, rolloff=1.6, attack=1.2, vib=0.5, hold=3.2), 37.45, 0.05, pan=+0.5)
    add_at(musicL, musicR, tone_stack(f * det, 5.0, nharm=4, rolloff=1.6, attack=1.2, vib=0.5, hold=3.2), 37.45, 0.05, pan=-0.5)

# ============ 4) منحنى التصعيد الرئيسي + الهبط لحظات انتقال التنقل ============
# التصعيد: كسب الموسيقى يرتفع تدريجياً من 0.30 إلى 1.00 مع المشاهد ثم خفوت ختامي مهيب
ESC = [(0.0, 0.0), (1.0, 0.30), (3.4, 0.36), (4.2, 0.42), (5.2, 0.48), (9.4, 0.55),
       (10.4, 0.62), (15.0, 0.68), (16.0, 0.74), (20.6, 0.79), (21.6, 0.85),
       (26.2, 0.89), (27.2, 0.94), (31.8, 0.97), (33.0, 1.00), (37.4, 0.94),
       (39.5, 0.85), (41.5, 0.72), (43.0, 0.0)]
t_all = np.arange(N) / SR
esc = np.interp(t_all, [p[0] for p in ESC], [p[1] for p in ESC])

duck = np.ones(N)
def duck_at(t0: float, depth: float, pre: float = 0.06, post: float = 0.75) -> None:
    """هبط مؤقت في كسب الموسيقى حول لحظة انتقال كي تُسمَع أصوات التنقل فوقها"""
    keys_t = (t0 - pre, t0 + 0.10, t0 + post)
    keys_v = (1.0, depth, 1.0)
    sel = (t_all >= t0 - pre) & (t_all <= t0 + post)
    duck[sel] *= np.interp(t_all[sel], keys_t, keys_v)

for s in (2, 3, 4, 5, 6, 7):
    duck_at(STARTS[s], 0.5)
duck_at(STARTS[1] + DURATIONS[1] - 0.95, 0.65, 0.05, 0.8)  # لحظة رنّة النجاح
musicL *= esc * duck
musicR *= esc * duck
pm = max(float(np.abs(musicL).max()), float(np.abs(musicR).max()), 1e-9)
musicL *= 0.62 / pm  # تثبيت ذروة الموسيقى — أصوات التنقل ستجلس فوقها بوضوح
musicR *= 0.62 / pm

# ============ 5) أصوات التنقل فوق الموسيقى ============

def make_whoosh() -> np.ndarray:
    """صفير تنقل ناعم: ضجيج مُرشَّح بانتقال قص متصاعد + جسم نغمي منزلق"""
    rng = np.random.default_rng(20261119)
    dur = 0.5
    n = int(SR * dur)
    noise = rng.uniform(-1.0, 1.0, n)
    out = np.empty(n)
    lp = 0.0
    for i in range(n):
        cutoff = 0.12 + 0.5 * math.sin(math.pi * i / n) ** 2
        lp += min(0.98, cutoff) * (noise[i] - lp)
        out[i] = lp
    envl = np.sin(math.pi * np.arange(n) / n) ** 1.5
    f = 280 + 520 * np.arange(n) / n
    tone = 0.12 * np.sin(2 * math.pi * f * np.arange(n) / SR) * envl
    return 0.85 * out * envl + tone

def make_chime() -> np.ndarray:
    """رنّة نجاح هادئة: نغمتان متناغمتان تتلاشيان ببطء — تأكيد الدخول"""
    n = sec(0.85)
    t = np.arange(n) / SR
    s = (0.42 * np.sin(2 * math.pi * 784.0 * t)
         + 0.30 * np.sin(2 * math.pi * 1174.66 * t)
         + 0.16 * np.sin(2 * math.pi * 1568.0 * t))
    envl = np.exp(-4.2 * t) * np.minimum(1.0, np.arange(n) / (SR * 0.012))
    return s * envl * 0.75

whoosh = make_whoosh()
chime = make_chime()
for s in range(1, 9):  # صفير عند بداية كل مشهد/عملية — من تسجيل الدخول حتى الختام
    add_at(musicL, musicR, whoosh, STARTS[s], 0.80)
add_at(musicL, musicR, chime, STARTS[1] + DURATIONS[1] - 0.95, 0.65)

pk = max(float(np.abs(musicL).max()), float(np.abs(musicR).max()), 1e-9)
gain = 0.95 / pk
musicL *= gain
musicR *= gain

def write_wav(path: Path, L: np.ndarray, R: np.ndarray) -> None:
    """كتابة مسار استيريو WAV 16bit — المداخل: قناة يسار/يمين، المخرج: ملف wav"""
    inter = np.empty(L.size * 2, dtype=np.int16)
    inter[0::2] = np.clip(L * 32767.0, -32768, 32767).astype(np.int16)
    inter[1::2] = np.clip(R * 32767.0, -32768, 32767).astype(np.int16)
    with wave.open(str(path), 'w') as w:
        w.setnchannels(2)
        w.setsampwidth(2)
        w.setframerate(SR)
        w.writeframes(inter.tobytes())

write_wav(SFX / 'track-full-v4.wav', musicL, musicR)
print(f'track-full-v4.wav OK — {TOTAL:.1f}s استيريو، ذروة {pk:.2f}')
print('منحنى التصعيد (RMS لكل مشهد):')
for s in range(1, 9):
    a, b = sec(STARTS[s]), sec(STARTS[s] + DURATIONS[s])
    r = float(np.sqrt(np.mean((musicL[a:b] ** 2 + musicR[a:b] ** 2) / 2.0)))
    print(f'  مشهد {s}: RMS={r:.3f}')

# ============ 6) مقاطع المشاهد — تُعاد استخدامها إن وُجدت ============

for i, dur in DURATIONS.items():
    seg = SEGS / f'seg-{i}.mp4'
    if seg.exists() and seg.stat().st_size > 10000:
        print(f'seg-{i}.mp4 موجود — تخطي')
        continue
    fade_out_st = max(0.0, dur - FADE)
    fps_in = FPS_IN / dur
    vf = (
        f'scale=1920:1080:flags=lanczos,'
        f'fade=t=in:st=0:d={FADE},'
        f'fade=t=out:st={fade_out_st:.3f}:d={FADE},'
        f'format=yuv420p'
    )
    subprocess.run([
        'ffmpeg', '-y', '-v', 'error',
        '-framerate', f'{fps_in:.6f}',
        '-i', str(FRAMES / f'scene-{i}-f%02d.png'),
        '-vf', vf, '-r', str(FPS_OUT), '-t', f'{dur:.3f}',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', '21',
        '-pix_fmt', 'yuv420p', '-an', str(seg),
    ], check=True)
    print(f'seg-{i}.mp4 OK ({dur}s)')

# ============ 7) دمج المقاطع ثم تركيب المسار الصوتي ============

list_file = SEGS / 'list.txt'
list_file.write_text(''.join(f"file 'seg-{i}.mp4'\n" for i in sorted(DURATIONS)), encoding='utf-8')
merged = SEGS / 'merged.mp4'
subprocess.run([
    'ffmpeg', '-y', '-v', 'error', '-f', 'concat', '-safe', '0',
    '-i', str(list_file), '-c', 'copy', str(merged),
], check=True)

subprocess.run([
    'ffmpeg', '-y', '-v', 'error',
    '-i', str(merged), '-i', str(SFX / 'track-full-v4.wav'),
    '-map', '0:v', '-map', '1:a',
    '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k',
    '-movflags', '+faststart', '-t', f'{TOTAL:.3f}', str(OUT_MP4),
], check=True)

# ============ 8) البوستر من إطار تسجيل الدخول الأول ============

shutil.copyfile(FRAMES / 'scene-1-f01.png', POSTER)

size_mb = OUT_MP4.stat().st_size / (1024 * 1024)
print(f'اكتمل التركيب: {OUT_MP4.name} — {size_mb:.1f}MB — {TOTAL:.1f} ثانية — موسيقى ملحمية متصاعدة + أصوات تنقل')
