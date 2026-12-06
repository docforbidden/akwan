/* =====[إعادة بناء العرض التقديمي — أكوان
  | المداخل: public/presentations/slides/slide-01..14.png (2560x1440 بكسل)
  | المخرجات: public/presentations/akwan-pitch.pptx بمقاس 16:9 بملء الشريحة (14 شريحة)
  |========= */
import PptxGenJS from 'pptxgenjs'

const pptx = new PptxGenJS()
// مقاس 16:9 القياسي (بوصة)
pptx.defineLayout({ name: 'AKWAN_169', width: 13.333, height: 7.5 })
pptx.layout = 'AKWAN_169'

for (let i = 1; i <= 14; i++) {
  const n = String(i).padStart(2, '0')
  const slide = pptx.addSlide()
  slide.addImage({ path: `public/presentations/slides/slide-${n}.png`, x: 0, y: 0, w: 13.333, h: 7.5 })
}

await pptx.writeFile({ fileName: 'public/presentations/akwan-pitch.pptx' })
console.log('✓ akwan-pitch.pptx')
