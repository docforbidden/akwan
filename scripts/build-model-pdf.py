# -*- coding: utf-8 -*-
# =====[توليد PDF للنموذج المصغر من الشرائح الصورية — أكوان
# المداخل: deck-src-jpg/slides-model/slide-NN.jpg
# المخرجات: public/presentations/akwan-mini-model.pdf — كل صفحة شريحة 16:9 دون إعادة ترميز
# ========
import img2pdf
from pathlib import Path

ROOT = Path('/home/z/my-project')
images = [str(ROOT / 'deck-src-jpg' / 'slides-model' / f'slide-{i:02d}.jpg') for i in range(1, 9)]
out = ROOT / 'public' / 'presentations' / 'akwan-mini-model.pdf'

# صفحة 16:9 مطابقة لأبعاد الشرائح (لا هوامش)
LAYOUT = img2pdf.get_layout_fun((img2pdf.mm_to_pt(338.667), img2pdf.mm_to_pt(190.5)))
with open(out, 'wb') as f:
    f.write(img2pdf.convert(images, layout_fun=LAYOUT))
print('✓ akwan-mini-model.pdf (8 صفحات)')
