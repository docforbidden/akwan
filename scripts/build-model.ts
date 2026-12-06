/* =====[بناء ملف PowerPoint الخارجي المنفصل للنموذج المصغر — أكوان
  | المداخل: deck-src-jpg/slides-model/slide-NN.jpg (2560x1440، جودة 92 كروما 4:4:4)
  | المخرجات: public/presentations/akwan-mini-model.pptx — 8 شرائح صورية كاملة 16:9
  | لماذا صورية؟ لتستقل الملفات كلياً عن خطوط جهاز العارض فتظهر العربية وRTL بنفس الشكل في كل مكان.
  |========= */
import PptxGenJS from 'pptxgenjs'

const pptx = new PptxGenJS()
pptx.defineLayout({ name: 'AKWAN_169', width: 13.333, height: 7.5 })
pptx.layout = 'AKWAN_169'
pptx.author = 'أكوان'
pptx.company = 'AKWAN'
pptx.title = 'أكوان — النموذج المصغر والبنية التحتية'

for (let i = 1; i <= 8; i++) {
  const n = String(i).padStart(2, '0')
  const slide = pptx.addSlide()
  slide.addImage({ path: `deck-src-jpg/slides-model/slide-${n}.jpg`, x: 0, y: 0, w: 13.333, h: 7.5 })
}

await pptx.writeFile({ fileName: 'public/presentations/akwan-mini-model.pptx' })
console.log('✓ akwan-mini-model.pptx (8 شرائح)')
