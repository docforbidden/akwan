// بذر رموز الدعوة الفريدة للمستخدمين الحاليين — تشغيل لمرة واحدة قبل إضافة الفهرس الفريد
import { PrismaClient } from '@prisma/client'
import { randomBytes } from 'crypto'

const db = new PrismaClient()

function genCode(): string {
  return randomBytes(4).toString('hex').toUpperCase().slice(0, 8)
}

async function main() {
  const users = await db.user.findMany({ where: { inviteCode: '' } || { inviteCode: null }, select: { id: true } })
  console.log(`users to backfill: ${users.length}`)
  const used = new Set<string>()
  const existing = await db.user.findMany({ where: { inviteCode: { not: '' } }, select: { inviteCode: true } })
  for (const u of existing) if (u.inviteCode) used.add(u.inviteCode)
  for (const u of users) {
    let code = genCode()
    while (used.has(code)) code = genCode()
    used.add(code)
    await db.user.update({ where: { id: u.id }, data: { inviteCode: code } })
  }
  console.log('done')
}

main().finally(() => db.$disconnect())
