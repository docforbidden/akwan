# -*- coding: utf-8 -*-
# =====[توليد PDF للعروض الأربعة من الشرائح الصورية — أكوان
# المداخل: deck-src-jpg/slides (ومجلدات slides-pm وslides-marketing وslides-budget) slide-NN.jpg (جودة 92 كروما 4:4:4)
# المخرجات: public/presentations/akwan-*.pdf — كل صفحة شريحة كاملة بنسبة 16:9 دون أي إعادة ترميز
# ملاحظة: البناء من الصور يضمن نفس مظهر PPTX تماماً — تشكيل عربي سليم وRTL وتفاصيل عريضة.
# الأصول: الأصل الكامل PNG في deck-src، وJPEG المبني عليها في deck-src-jpg (أنشأهما optimize-assets.ts).
# ========
import img2pdf
from pathlib import Path

ROOT = Path('/home/z/my-project')

DECKS = [
    ('slides',           'akwan-pitch',              14),
    ('slides-pm',        'akwan-project-management', 12),
    ('slides-marketing', 'akwan-marketing',          12),
    ('slides-budget',    'akwan-budget-shares',      12),
]

# صفحة 16:9 مطابقة لأبعاد الشرائح (لا هوامش)
LAYOUT = img2pdf.get_layout_fun((img2pdf.mm_to_pt(338.667), img2pdf.mm_to_pt(190.5)))

for src_name, file_name, total in DECKS:
    out_dir = ROOT / 'deck-src-jpg' / src_name
    images = [str(out_dir / f'slide-{i:02d}.jpg') for i in range(1, total + 1)]
    out = ROOT / 'public' / 'presentations' / f'{file_name}.pdf'
    with open(out, 'wb') as f:
        f.write(img2pdf.convert(images, layout_fun=LAYOUT))
    print(f'✓ {file_name}.pdf ({total} صفحة)')

print('اكتمل توليد ملفات PDF')
