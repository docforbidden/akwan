/* =====[توزيع رموز PIN السداسية لكل مستخدم — أكوان
  | المداخل: db/custom.db — كل مستخدم بدون pin (أو بـ pin فارغ)
  | المخرجات: رمز PIN فريد من 6 أرقام لكل مستخدم (CSPRNG randomInt مع إعادة المحاولة عند التعارض)
  |========= */
import { randomInt } from 'crypto'
import { PrismaClient } from '@prisma/client'

const prisma = new PrismaClient()

async function main(): Promise<void> {
  const users = await prisma.user.findMany({ where: { pin: null }, select: { id: true, name: true } })
  console.log(`مستخدمون بلا PIN: ${users.length}`)
  let assigned = 0
  for (const u of users) {
    // حتى 8 محاولات لتوليد رمز فريد — التعارض شديد الندرة (900000 تركيبة)
    for (let attempt = 0; attempt < 8; attempt++) {
      const pin = String(randomInt(100000, 1000000))
      try {
        await prisma.user.update({ where: { id: u.id }, data: { pin } })
        assigned++
        console.log(`  ✓ ${u.name}: ${pin}`)
        break
      } catch (err) {
        // تعارض الرمز الفريد — نعيد المحاولة برمز آخر
        const msg = err instanceof Error ? err.message : ''
        if (!msg.includes('Unique') || attempt === 7) throw err
      }
    }
  }
  console.log(`تم توزيع ${assigned} رمز PIN`)
}

main()
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
  .finally(() => prisma.$disconnect())
