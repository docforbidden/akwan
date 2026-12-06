/* =====[بناء العروض الأربعة بصيغة صورية محكمة — أكوان
  | المداخل: deck-src-jpg/slides (ومجلدات slides-pm وslides-marketing وslides-budget) slide-NN.jpg (2560x1440، جودة 92 كروما 4:4:4)
  | المخرجات: public/presentations/akwan-*.pptx — كل شريحة صورة كاملة 16:9
  | لماذا صورية؟ لتستقل الملفات كلياً عن خطوط جهاز العارض (PowerPoint/WPS/LibreOffice)
  | فتظهر العربية وRTL والتفاصيل العريضة بنفس الشكل في كل مكان — لا حروف مشوهة أو صينية الشكل.
  | الأصول: الأصل الكامل PNG في deck-src، وJPEG المبني عليها في deck-src-jpg (أنشأهما optimize-assets.ts).
  |========= */
import PptxGenJS from 'pptxgenjs'

const DECKS: Array<{ dir: string; file: string; count: number; title: string }> = [
  { dir: 'slides',           file: 'akwan-pitch',                count: 14, title: 'أكوان — عرض المنصة المتكامل' },
  { dir: 'slides-pm',        file: 'akwan-project-management',   count: 12, title: 'أكوان — إدارة المشروع' },
  { dir: 'slides-marketing', file: 'akwan-marketing',            count: 12, title: 'أكوان — خطة التسويق' },
  { dir: 'slides-budget',    file: 'akwan-budget-shares',        count: 12, title: 'أكوان — الموازنة العامة وتقسيم الأسهم' },
]

for (const d of DECKS) {
  const pptx = new PptxGenJS()
  pptx.defineLayout({ name: 'AKWAN_169', width: 13.333, height: 7.5 })
  pptx.layout = 'AKWAN_169'
  pptx.author = 'أكوان'
  pptx.company = 'AKWAN'
  pptx.title = d.title

  for (let i = 1; i <= d.count; i++) {
    const n = String(i).padStart(2, '0')
    const slide = pptx.addSlide()
    slide.addImage({ path: `deck-src-jpg/${d.dir}/slide-${n}.jpg`, x: 0, y: 0, w: 13.333, h: 7.5 })
  }

  await pptx.writeFile({ fileName: `public/presentations/${d.file}.pptx` })
  console.log(`✓ ${d.file}.pptx (${d.count} شريحة)`)
}
console.log('اكتمل بناء العروض الأربعة')
