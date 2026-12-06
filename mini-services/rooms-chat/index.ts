/* ============================================================================
   index.ts (mini-services/rooms-chat) — خدمة الإشارات (Signaling) لغرف أكوان
   لماذا وُجد: خدمة مستقلة عن تطبيق Next.js توفر الدردشة الفورية متعددة الغرف
   والمكالمات الجماعية بالفيديو والصوت (WebRTC mesh) — Next.js لا يخدم websockets.
   المداخل: مقابس socket.io — أحداث يستقبلها الخادم:
     (auth: { token } عند الاتصال — قيمة الجلسة الموقعة للتوثيق)
     join { roomKey? }                              دخول غرفة دردشة
     chat:send { content, roomKey? }                إرسال رسالة دردشة
     typing { roomKey? }                            مؤشر «يكتب الآن»
     call:join { roomKey, groupKey?, title?, meetingId?, voiceOnly? }  دخول مكالمة
     call:media { roomKey, muted?, camOff?, sharing?, recording? }              حالة الوسائط + علم التسجيل
     call:signal { roomKey, to, kind: offer|answer|ice, payload }               إشارات WebRTC
     call:hand { roomKey, up }                            رفع/خفض اليد داخل المكالمة (دائم حتى الخفض)
     call:reaction { roomKey, emoji }                     تفاعل إيموجي عابر (قائمة بيضاء)
     call:leave { roomKey }                         مغادرة المكالمة
     ptt:join { roomKey }                           دخول قناة الرد الصوتي (غرف الاختبار)
     ptt:start                                      ضغطة المختبر: طلب فتح الميكروفون
     ptt:stop                                       رفع الإصبع: إيقاف فوري
     ptt:signal { roomKey, to, kind, payload }      إشارات WebRTC — حصراً مختبر↔أستاذ
   المخرجات (أحداث تُبَث للعملاء):
     chat:message | users | typing | room-error | call:joined | call:peers | call:signal | call:error
     call:host (ملكية المكالمة: pending انقطاع المالك في فترة سماح / transferred نقل رسمي / reclaimed استعادة)
     call:hand (رفع/خفض يد لحظي) | call:reaction (تفاعل عابر)
     preview:frame (إطار معاينة مصغر لبطاقة الغرفة) | preview:state (بدأ/انتهى البث المباشر)
     ptt:state | ptt:joined | ptt:started | ptt:talking | ptt:stopped | ptt:signal | ptt:error
   نقل الملكية (منع تعطل المكالمة بموت مضيفها):
     أول من يفتح المكالمة مالكها. عند انقطاعه: فترة سماح 20ث تعود بعدها يستعيد
     مقعده (وتبويب ثانٍ لنفس المستخدم يستلم فوراً)، وانقضاؤها تنقل الملكية خادمياً
     للمرشح الأعلى: طاقم الغرفة أولاً ثم الأقدم دخولاً — ويزرع hostId في سجل
     الجلسة فيصبح المالك الجديد صاحب زر التسجيل فعلاً. لا مالكين اثنين أبداً.
   الأمان (منع التلصص):
     1) توثيق إلزامي: كل اتصال يثبّت هويته بقيمة الجلسة الموقعة عبر
        POST /api/rooms/verify-session — الهوية المرسلة داخل الأحداث تُتجاهل كلياً
     2) صلاحيات الغرف: كل دخول دردشة/مكالمة يتحقق عبر POST /api/rooms/authorize
        بنمط الوصول (mode) المناسب:
        مجتمع: أي موثق | اجتماع: مضيفه ومدعووه | محادثة خاصة: طرفاها | غرفة مشتركة:
        الدردشة للجلسات الموثقة والمكالمة بمفتاحها أو لمالكها
     3) إعادة التحقق عند كل إرسال رسالة — لا تسلل بعد الدخول
   النماذج: لا وصول مباشر لقاعدة البيانات — الحفظ عبر API داخلية في Next.js:
     POST /api/rooms/messages (الرسائل) و POST|PATCH /api/rooms/calls (سجل جلسات المكالمات)
   ============================================================================ */
import { createServer } from 'http'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { Server, type Socket } from 'socket.io'

/* ===================== قناة الدفع الداخلية + غرف المستخدمين =====================
   لماذا وُجد: مسارات Next.js تحتاج دفع إشعارات/تحديثات لحظية إلى عملاء محددين
   (جرس الإشعارات، تحديث لوحة الاجتماعات، الوكز). كل مقبس موثق ينضم تلقائياً
   لغرفة user:<id>، والخدمة تعرض منفذ إصدار داخلي 3004 محمي برمز الخدمة
   الداخلية نفسه: POST /internal/emit (دفع لمستخدمين أو غرف) و
   GET /internal/presence (من متصل الآن — حالة الاتصال في جهات الاتصال).
   ============================================================================ */

const EMIT_PORT = Number(process.env.AKWAN_EMIT_PORT || 3004)

interface EmitBody {
  users?: string[]
  rooms?: string[]
  event: string
  payload: unknown
}

/* ===================== محرك الحضور الموحد =====================
   لماذا وُجد: نظام الخطوط والحضور يطلب حالة لحظية موثوقة لكل مستخدم:
   متصل / في محادثة / مكالمة صوتية / مكالمة فيديو / عاد للاتصال / غير متصل.
   المصدر الحي الوحيد هنا: عدد الجلسات المفتوحة لكل مستخدم + نشاطاته.
   - liveUsers: عدد المقابس الموثقة لكل مستخدم + آخر انقطاع + لحظة العودة
   - activity: نشاطات مؤقتة (في محادثة بمهلة، في مكالمة حتى المغادرة)
   - النبض: presence:poke للمشتركين فقط — وفلترة المشتركين عبر Next
     (/api/contact/presence-allowed) فلا يتسرب شيء للمحظور أو الملف المخفي
   - انتهاء صلاحية الحالات القديمة: مكتسح دوري (مهلة المحادثة دقيقتان)
   ============================================================================ */

interface LiveUser {
  sockets: Set<string>
  lastDisconnectedAt: number | null
  reconnectedAt: number | null
}
const liveUsers = new Map<string, LiveUser>()
interface UserActivity {
  kind: 'IN_CHAT' | 'IN_VOICE' | 'IN_VIDEO'
  since: number
  expiresAt: number | null // مهلة النشاطات الزمنية (محادثة) — المكالمات حتى المغادرة
}
const activity = new Map<string, UserActivity>()

// مهلة نشاط «في محادثة» — تتجدد مع كل رسالة وتنتهي بعد هدوء دقيقتين
const CHAT_ACTIVITY_TTL = 120_000
// حاجز أمان للمكالمات المتروكة (انقطاع مفاجئ دون call:leave) — 6 ساعات ثم تُمسح
const CALL_ACTIVITY_SAFETY_TTL = 6 * 3600_000

const setActivity = (userId: string, kind: UserActivity['kind'], ttlMs: number | null): void => {
  const prev = activity.get(userId)
  const since = prev && prev.kind === kind && prev.since ? prev.since : Date.now()
  activity.set(userId, { kind, since, expiresAt: ttlMs ? Date.now() + ttlMs : null })
  pokePresence(userId)
}
const clearActivity = (userId: string, kind?: UserActivity['kind']): void => {
  const cur = activity.get(userId)
  if (!cur) return
  if (kind && cur.kind !== kind) return
  activity.delete(userId)
  pokePresence(userId)
}

// اتصال مقبل موثق: تحديث خريطة الحياة ونبض العودة بعد انقطاع
const markConnected = (userId: string, socketId: string): void => {
  let lu = liveUsers.get(userId)
  if (!lu) {
    lu = { sockets: new Set(), lastDisconnectedAt: null, reconnectedAt: null }
    liveUsers.set(userId, lu)
  }
  lu.sockets.add(socketId)
  if (lu.sockets.size === 1) {
    // أول مقبس بعد انقطاع — «عاد للاتصال» لمدة دقيقة ثم يعود «متصل» عادي
    if (lu.lastDisconnectedAt) lu.reconnectedAt = Date.now()
    lu.lastDisconnectedAt = null
    pokePresence(userId)
  }
}
const markDisconnected = (userId: string, socketId: string): void => {
  const lu = liveUsers.get(userId)
  if (!lu) return
  lu.sockets.delete(socketId)
  if (lu.sockets.size === 0) {
    lu.lastDisconnectedAt = Date.now()
    lu.reconnectedAt = null
    activity.delete(userId) // انقطاع الاتصال ينهي كل النشاطات فوراً
    pokePresence(userId)
  }
}

/* ==== اشتراكات النبض: مقبس → المشاهد وقائمة من يتابعهم (بعد الفلترة الخصوصية) ==== */
const presenceWatchers = new Map<string, { viewerId: string; userIds: Set<string> }>()
const lastPokeAt = new Map<string, number>() // خنق النبض: نبضة لكل مستخدم كل ثانية ونصف كحد أقصى
const pokeTimers = new Map<string, ReturnType<typeof setTimeout>>()

function emitPoke(userId: string): void {
  lastPokeAt.set(userId, Date.now())
  for (const [sid, w] of presenceWatchers) {
    if (w.userIds.has(userId)) {
      io.of('/').to(sid).emit('presence:poke', { userId, at: Date.now() })
    }
  }
}

function pokePresence(userId: string): void {
  const now = Date.now()
  const last = lastPokeAt.get(userId) ?? 0
  const gap = now - last
  if (gap < 1500) {
    // تجميع ذيلي: لا تُسقط نبضة تغيّر أبداً — أجّلها حتى انتهاء النافذة (الأخيرة تكفي)
    if (!pokeTimers.has(userId)) {
      const t = setTimeout(() => {
        pokeTimers.delete(userId)
        emitPoke(userId)
      }, Math.max(50, 1500 - gap))
      pokeTimers.unref?.()
      void t
      pokeTimers.set(userId, t)
    }
    return
  }
  emitPoke(userId)
}

// مكتسح دوري: انتهاء صلاحية النشاطات الزمنية + تنظيف لحظة العودة بعد دقيقة + خنق النبض
setInterval(() => {
  const now = Date.now()
  for (const [uid, a] of activity) {
    if (a.expiresAt && a.expiresAt <= now) {
      activity.delete(uid)
      pokePresence(uid)
    }
  }
  for (const [uid, lu] of liveUsers) {
    if (lu.reconnectedAt && now - lu.reconnectedAt > 60_000) {
      lu.reconnectedAt = null
      pokePresence(uid)
    }
  }
  if (lastPokeAt.size > 5000) lastPokeAt.clear()
  if (pokeTimers.size > 5000) pokeTimers.clear()
}, 5_000)

// خادم HTTP داخلي منفصل — لا يمر عبر Caddy ولا يُعرَض خارجياً
const internalServer = Bun.serve({
  port: EMIT_PORT,
  hostname: '127.0.0.1', // داخلي حصرياً على الحاسوب نفسه
  async fetch(req) {
    const url = new URL(req.url)
    // حماية بالرمز الداخلي المشترك — مطابق لتحقق مسارات الحفظ في Next.js
    const auth = req.headers.get('x-akwan-internal') || ''
    const expected = internalToken()
    if (!expected || auth !== expected) {
      return new Response(JSON.stringify({ error: 'internal only' }), { status: 403 })
    }

    if (req.method === 'POST' && url.pathname === '/internal/emit') {
      try {
        const body = (await req.json()) as EmitBody
        if (!body || typeof body.event !== 'string' || !body.event) {
          return new Response(JSON.stringify({ error: 'event required' }), { status: 400 })
        }
        const ioRef = io.of('/')
        let targets = 0
        for (const uid of Array.isArray(body.users) ? body.users : []) {
          if (typeof uid === 'string' && uid) {
            ioRef.to(`user:${uid}`).emit(body.event, body.payload)
            targets++
          }
        }
        for (const room of Array.isArray(body.rooms) ? body.rooms : []) {
          if (typeof room === 'string' && room) {
            ioRef.to(room).emit(body.event, body.payload)
            targets++
          }
        }
        return new Response(JSON.stringify({ ok: true, targets }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      } catch {
        return new Response(JSON.stringify({ error: 'bad request' }), { status: 400 })
      }
    }

    if (req.method === 'GET' && url.pathname === '/internal/presence') {
      // من متصل الآن من مجموعة مستخدمين — حالة الاتصال في نظرة جهة الاتصال
      // (محدّث لاستخدام خريطة الحياة الكاملة لا غرف الدردشة فقط)
      const ids = (url.searchParams.get('users') || '').split(',').filter(Boolean)
      const result = ids.filter((id) => (liveUsers.get(id)?.sockets.size ?? 0) > 0)
      return new Response(JSON.stringify({ online: result }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (req.method === 'GET' && url.pathname === '/internal/presence-full') {
      // اللقطة الحية الكاملة: متصلين + نشاطات + عائدو الاتصال — تستهلكها طبقة الحضور في Next
      const ids = (url.searchParams.get('users') || '').split(',').filter(Boolean)
      const online: string[] = []
      const act: Record<string, { kind: string; since: string }> = {}
      const back: Record<string, string> = {}
      for (const id of ids) {
        if ((liveUsers.get(id)?.sockets.size ?? 0) > 0) online.push(id)
        const a = activity.get(id)
        if (a) act[id] = { kind: a.kind, since: new Date(a.since).toISOString() }
        const rc = liveUsers.get(id)?.reconnectedAt
        if (rc) back[id] = new Date(rc).toISOString()
      }
      return new Response(JSON.stringify({ online, activity: act, reconnected: back }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (req.method === 'GET' && url.pathname === '/internal/call-rooms') {
      // عدد المشاركين الحيين في غرف مكالمات محددة — أساس «مباشرة الآن» على بطاقات الغرف:
      // الدليل يستعلم بمفاتيح غرف shared-* فيدمج المسار مع عدّاد النبض في Next
      const ids = (url.searchParams.get('ids') || '').split(',').filter(Boolean).slice(0, 300)
      const counts: Record<string, number> = {}
      for (const id of ids) {
        const room = callRooms.get(id)
        if (room && room.peers.size > 0) counts[id] = room.peers.size
      }
      return new Response(JSON.stringify({ counts }), {
        status: 200,
        headers: { 'Content-Type': 'application/json' },
      })
    }

    if (req.method === 'POST' && url.pathname === '/internal/poke') {
      // نبض تغيّر حالة لمستخدم من خارج دورة المقبس (مثلاً تغيير إعدادات الخطوط) —
      // فتتجدد الشارات والنوافذ المفتوحة لحظياً لكل المشتركين المصرح لهم
      try {
        const body = (await req.json()) as { userId?: string }
        if (typeof body.userId === 'string' && body.userId) pokePresence(body.userId)
        return new Response(JSON.stringify({ ok: true }), {
          status: 200,
          headers: { 'Content-Type': 'application/json' },
        })
      } catch {
        return new Response(JSON.stringify({ error: 'bad request' }), { status: 400 })
      }
    }

    return new Response(JSON.stringify({ error: 'not found' }), { status: 404 })
  },
})

/* ===================== مجدول الصيانة الخادمية (أرشفة/تذكيرات/تكرار) =====================
   يجري كل 30 ثانية ويُجري جولة كاملة فور الإقلاع — لو توقف الخادم ساعات
   تُنجز المتأخرات عند أول إقلاع (معالجة حالات التوقف وإعادة التشغيل).
   التعريف والإقلاع في أسفل الملف بعد اكتمال الثوابت — تجنب TDZ.
   ============================================================================ */

async function runMaintenanceTick(): Promise<void> {
  try {
    const res = await fetch(`${AKWAN_API}/api/comms/maintenance`, {
      method: 'POST',
      headers: internalHeaders(),
      body: JSON.stringify({}),
      signal: AbortSignal.timeout(15000),
    })
    if (!res.ok) {
      console.warn('[akwan-rooms-chat] صيانة: استجابة غير سليمة', res.status)
      return
    }
    const data = (await res.json()) as { archived?: number; reminders?: number }
    if (data && (data.archived || data.reminders)) {
      console.log(`[akwan-rooms-chat] صيانة: أرشفة=${data.archived ?? 0} تذكير=${data.reminders ?? 0}`)
    }
  } catch {
    // Next.js قد يكون يعيد الإقلاع — الجولة القادمة تكمل
  }
}

// المنفذ: 3003 — خدمة مستقلة عن Next.js (المنفذ 3000)؛ الاتصال من الواجهة عبر io('/?XTransformPort=3003') بمسار '/'
const PORT = 3003
// عنوان API تطبيق Next.js الداخلي لعمليات الحفظ في قاعدة البيانات
const AKWAN_API = process.env.AKWAN_API || 'http://127.0.0.1:3000'
// رمز الخدمة الداخلية المشترك — مصدر واحد بين الخدمتين (مطابق لنمط session-secret):
// متغير البيئة AKWAN_INTERNAL_TOKEN أو ملف db/internal-token.key في جذر المشروع
// (يُقرأ بكسل عند كل استدعاء حتى لا تُثبّت قيمة فارغة عند الإقلاع قبل جهوز الملف)
const ROOT_DB_DIR = path.join(import.meta.dir, '..', '..', 'db')
let cachedInternalToken: string | null = null
function internalToken(): string {
  if (cachedInternalToken) return cachedInternalToken
  const env = process.env.AKWAN_INTERNAL_TOKEN
  if (env && env.length >= 24) {
    cachedInternalToken = env
    return env
  }
  try {
    const file = path.join(ROOT_DB_DIR, 'internal-token.key')
    if (existsSync(file)) {
      const fromFile = readFileSync(file, 'utf8').trim()
      if (fromFile.length >= 24) {
        cachedInternalToken = fromFile
        return fromFile
      }
    }
  } catch {
    /* تجاهل: يعاد المحاولة في الاستدعاء التالي بعد جهوز الملف */
  }
  return ''
}
// ترويسات الاستدعاء الداخلي الموحدة: نوع المحتوى + رمز الخدمة الحالي
const internalHeaders = (): Record<string, string> => ({
  'Content-Type': 'application/json',
  'x-akwan-internal': internalToken(),
})
// غرف المكالمات: meeting-<id> | shared-<id> (تشمل الغرف الخاصة shared-pv-*) |
// studio-<sessionId> — مكالمات ورشة الاستديو الموحد —
// مفتاح community أُزيل: غرفة الشات العامة الموحدة أُلغيت لصالح الغرف المستقلة
// نفس النمط مكرر في src/lib/room-keys.ts — عدّلهما معاً
const CALL_KEY_RE = /^(meeting-[A-Za-z0-9_-]{6,64}|shared-[A-Za-z0-9_-]{6,64}|studio-[A-Za-z0-9_-]{6,64})$/
// غرف الدردشة: shared-<id> (تشمل المحادثات الخاصة shared-pv-*)
const CHAT_KEY_RE = /^(shared-[A-Za-z0-9_-]{6,64})$/
// الحد الأقصى لمشاركي غرفة مكالمة واحدة (WebRTC mesh: كل زيادة تُثقل متصفحات الجميع)
const MAX_CALL_PEERS = 8

const httpServer = createServer()
const io = new Server(httpServer, {
  // DO NOT change the path, it is used by Caddy to forward the request to the correct port
  path: '/',
  // CORS مفتوح لكل المصادر: الخدمة داخلية خلف وسيط Caddy ولا تعتمد على الكوكيز؛ عند فضحها للإنترنت مباشرة يجب تقييد origin
  cors: { origin: '*', methods: ['GET', 'POST'] },
  pingTimeout: 60000,
  pingInterval: 25000,
})

/* ===================== توثيق الهوية والصلاحيات (خادمياً) ===================== */

interface VerifiedUser {
  id: string
  name: string
}

/** توثيق قيمة الجلسة الموقعة عبر API داخلية — يعيد الهوية الحقيقية أو null */
async function verifySession(token: string): Promise<VerifiedUser | null> {
  try {
    const res = await fetch(`${AKWAN_API}/api/rooms/verify-session`, {
      method: 'POST',
      headers: internalHeaders(),
      body: JSON.stringify({ token }),
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { user?: VerifiedUser }
    return data.user && data.user.id ? { id: data.user.id, name: data.user.name } : null
  } catch {
    return null
  }
}

interface AuthorizeResult {
  ok: boolean
  code?: string
  message?: string
  /** معلومات قناة الرد الصوتي السريع — فقط مع mode 'ptt': من هو المعلم هنا */
  ptt?: { isTeacher: boolean; teacherName: string }
  /** أقفال الوسائط الفعالة للعضو من نظام صلاحيات الغرفة — فقط مع mode 'call' */
  call?: { micLocked: boolean; camBlocked: boolean; shareBlocked: boolean }
}

/** التحقق من صلاحية مستخدم موثق للدخول إلى غرفة (دردشة أو مكالمة أو معاينة) عبر API داخلية
 *  mode: 'chat' لدخول الدردشة، و'chat-send' لإرسال رسالة (بوابة الخطوط للمحادثات الخاصة)،
 *  و'call' للانضمام للمكالمات، و'screen' لفحص صلاحية مشاركة الشاشة لحظياً،
 *  و'preview' لاشتراك المعاينة الحية على بطاقات الغرف (إطارات مصغرة — بلا تفاعل) */
async function authorizeRoom(
  userId: string,
  roomKey: string,
  mode: 'chat' | 'chat-send' | 'call' | 'screen' | 'preview',
  groupKey?: string
): Promise<AuthorizeResult & { staff?: boolean }> {
  try {
    const res = await fetch(`${AKWAN_API}/api/rooms/authorize`, {
      method: 'POST',
      headers: internalHeaders(),
      body: JSON.stringify({ roomKey, userId, groupKey: groupKey || null, mode }),
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return { ok: false, code: 'FORBIDDEN', message: 'تعذر التحقق من صلاحية الغرفة' }
    const data = (await res.json()) as AuthorizeResult & { staff?: boolean }
    if (!data.ok) return { ok: false, code: data.code || 'FORBIDDEN', message: data.message || 'غير مصرّح لك بالدخول لهذه الغرفة' }
    return { ok: true, ptt: data.ptt, call: data.call, staff: data.staff === true }
  } catch {
    return { ok: false, code: 'FORBIDDEN', message: 'تعذر التحقق من صلاحية الغرفة' }
  }
}

/* ===================== دردشة الغرف (متعددة الغرف) ===================== */

interface Presence {
  user: VerifiedUser // الهوية الموثقة خادمياً — لا هوية من العميل
  chatRoom: string
}
interface ChatMessage {
  id: string
  roomId: string
  senderId: string
  senderName: string
  content: string
  kind: 'user' | 'system'
  createdAt: string
  persisted?: boolean
  /** مرفق الملف/المستند — JSON نصي صارم الصياغة {name,size,kind,url} (اختياري) */
  attachment?: string
}

const presence = new Map<string, Presence>() // socket.id → هوية موثقة + غرفة الدردشة

const localId = () => `local-${Math.random().toString(36).slice(2, 11)}`
// رسالة نظام جاهزة (المرسل «أكوان») للإعلانات التلقائية مثل الانضمام والمغادرة
const systemMessage = (roomId: string, content: string): ChatMessage => ({
  id: localId(),
  roomId,
  senderId: 'system',
  senderName: 'أكوان',
  content,
  kind: 'system',
  createdAt: new Date().toISOString(),
})

/** قائمة الحاضرين في غرفة دردشة معينة (بدون تكرار لنفس المستخدم) */
const usersList = (chatRoom: string) => {
  const seen = new Set<string>()
  const list: Array<{ userId: string; userName: string }> = []
  for (const p of presence.values()) {
    if (p.chatRoom !== chatRoom || seen.has(p.user.id)) continue
    seen.add(p.user.id)
    list.push({ userId: p.user.id, userName: p.user.name })
  }
  return list
}

const emitUsers = (chatRoom: string) => {
  io.of('/').to(`chat:${chatRoom}`).emit('users', { roomKey: chatRoom, users: usersList(chatRoom) })
}

/** حفظ الرسالة عبر API Next.js واستبدال المعرّف المؤقت بمعرّف قاعدة البيانات (مهلة 4 ثوان) */
async function persistMessage(msg: ChatMessage): Promise<boolean> {
  try {
    const res = await fetch(`${AKWAN_API}/api/rooms/messages`, {
      method: 'POST',
      headers: internalHeaders(),
      body: JSON.stringify({
        roomId: msg.roomId,
        senderId: msg.senderId,
        senderName: msg.senderName,
        content: msg.content,
        kind: msg.kind,
        ...(typeof (msg as { attachment?: string }).attachment === 'string' ? { attachment: (msg as { attachment?: string }).attachment } : {}),
      }),
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return false
    const data = (await res.json()) as { message?: { id: string; createdAt: string } }
    if (data.message) {
      msg.id = data.message.id
      msg.createdAt = new Date(data.message.createdAt).toISOString() || msg.createdAt
    }
    return true
  } catch {
    return false
  }
}

/* ===================== مكالمات الفيديو والصوت (WebRTC Signaling) ===================== */

interface CallPeer {
  userId: string
  userName: string
  muted: boolean
  camOff: boolean
  sharing: boolean
  recording: boolean // تسجيل صريح من المضيف — يُبث للجميع ويصل مع القائمة للمتأخرين
  voiceOnly: boolean
  // رفع اليد داخل المكالمة — يبقى ظاهراً حتى خفضه صاحبه (طلب التحدث الدائم)
  handUp: boolean
  handAt: number
  joinedAt: number
  /** من طاقم الغرفة (مالك/مشرف/مساعد)؟ — أساس أولوية الترشيح عند نقل الملكية */
  staff: boolean
}

/** هوية المالك الرسمية للمكالمة — userId هو المرجع الثابت لا مقبس عابر */
interface CallHost {
  sid: string
  userId: string
  name: string
}

interface CallRoomState {
  peers: Map<string, CallPeer> // socket.id → peer
  maxPeers: number
  sessionId: string | null
  title: string | null
  meetingId: string | null
  /** المالك الحالي — أول من فتح المكالمة، ثم من انتقلت إليه الملكية خادمياً */
  host: CallHost | null
  /** لحة انقطاع المالك — أساس نافذة السماح قبل النقل */
  hostLeftAt: number | null
  /** مؤقّت انقضاء فترة السماح — يُلغى عند عودة المالك أو خلوّ الغرفة */
  hostGraceTimer: ReturnType<typeof setTimeout> | null
}

const callRooms = new Map<string, CallRoomState>() // roomKey → حالة الغرفة في الذاكرة (تُحذف عند خلوّها)

/* ===================== قناة المعاينة الحية على بطاقات الغرف (preview:*) =====================
   لماذا وُجد: بطاقة الغرفة تعرض معاينة مصغرة لما يجري داخل الاجتماع قبل الدخول —
   بث مصور منخفض الموارد: طرف في المكالمة يلتقط إطار JPEG مصغر كل ثانيتين ويرسله
   هنا، والخدمة تُريله حصراً للمشتركين المصرح لهم (وضع 'preview' عبر بوابة الصلاحيات)
   ولا تنشئ أي اتصال WebRTC للزائر الباحث في البطاقات — لا صوت ولا تفاعل ولا عناوين
   حساسة. الخصوصية مفروضة خادمياً: غرف الاختبار محرومة إطلاقاً، والمالك يوقف المعاينة
   بقرار وحده، والمفتاحية/المحدودة لأعضائها فقط، ولا ترحيل إطارات حين لا مشاهد أصلاً.
   ============================================================================ */

// مفاتيح المعاينة: غرف مستقلة فقط — لا محادثات خاصة ولا اجتماعات
const PREVIEW_KEY_RE = /^shared-[A-Za-z0-9_-]{6,64}$/
// أقصى حجم لإطار المعاينة (dataURL base64) — نحو 220KB كافٍ لـ 640×360 جودة متوسطة
const PREVIEW_FRAME_MAX = 300_000
// أدنى فاصل زمني بين إطارين مُرَحّلين لكل غرفة — خنق خادمي يحفظ الموارد
const PREVIEW_RELAY_MIN_MS = 1500

interface PreviewRoomState {
  subscribers: Set<string> // socket.id للمشتركين المصرح لهم
  frame: string | null // آخر إطار مخبأ — يُرسل فوراً للمشترك الجديد
  frameAt: number
  lastRelayAt: number
}
const previewRooms = new Map<string, PreviewRoomState>()

function previewRoom(roomKey: string): PreviewRoomState {
  let st = previewRooms.get(roomKey)
  if (!st) {
    st = { subscribers: new Set(), frame: null, frameAt: 0, lastRelayAt: 0 }
    previewRooms.set(roomKey, st)
  }
  return st
}

/** إشعار المشاهدين بحالة البث المباشر للغرفة (بدأت/انتهت) — بطاقات تصفر معروضها فوراً */
function broadcastPreviewState(roomKey: string, live: boolean): void {
  const st = previewRooms.get(roomKey)
  if (!st || st.subscribers.size === 0) return
  io.of('/').to(`preview:${roomKey}`).emit('preview:state', { roomKey, live })
}

// ==== نقل ملكية المكالمة: فترة سماح بعد انقطاع المالك ثم نقل رسمي ====
// لماذا وُجد: المكالمة تنقطع بحياة مضيفها فقط إن مات مقبسه بلا بديل —
// المشكلة السابقة: hostId في قاعدة البيانات يتجمد على المالك المنقطع
// فيتعطل زر التسجيل ويضيع من هو «المسؤول» عن الجلسة.
const HOST_GRACE_MS = 20_000

const hostInfo = (room: CallRoomState) =>
  room.host ? { sid: room.host.sid, userId: room.host.userId, name: room.host.name } : null

const peersList = (room: CallRoomState) =>
  Array.from(room.peers.entries()).map(([sid, p]) => ({
    sid,
    userId: p.userId,
    userName: p.userName,
    muted: p.muted,
    camOff: p.camOff,
    sharing: p.sharing,
    recording: p.recording,
    voiceOnly: p.voiceOnly,
    handUp: p.handUp,
    handAt: p.handAt,
  }))

function broadcastPeers(roomKey: string, room: CallRoomState) {
  // المالك يُرسل مع القائمة — كل عميل يعرف من هو المالك الحقيقي لحظياً (لا ادعاء واجهة)
  io.of('/').to(`call:${roomKey}`).emit('call:peers', { roomKey, peers: peersList(room), host: hostInfo(room) })
}

/** تسجيل جلسة المكالمة في قاعدة البيانات عند أول انضمام */
async function createCallSession(
  roomKey: string,
  hostId: string,
  hostName: string,
  title: string | null,
  meetingId: string | null
): Promise<string | null> {
  try {
    const res = await fetch(`${AKWAN_API}/api/rooms/calls`, {
      method: 'POST',
      headers: internalHeaders(),
      body: JSON.stringify({ roomKey, hostId, hostName, title, meetingId }),
      signal: AbortSignal.timeout(4000),
    })
    if (!res.ok) return null
    const data = (await res.json()) as { session?: { id: string } }
    return data.session?.id ?? null
  } catch {
    return null
  }
}

/** ختم الجلسة عند خروج آخر مشارك */
async function endCallSession(sessionId: string, participantCount: number) {
  try {
    await fetch(`${AKWAN_API}/api/rooms/calls/${sessionId}`, {
      method: 'PATCH',
      headers: internalHeaders(),
      body: JSON.stringify({ endedAt: new Date().toISOString(), participantCount }),
      signal: AbortSignal.timeout(4000),
    })
  } catch {
    // سجل المكالمات ليس حرجاً — نتجاهل الفشل
  }
}

/** تحديث مالك الجلسة الرسمي في قاعدة البيانات — أساس زر التسجيل للمالك الجديد */
async function updateSessionHost(sessionId: string | null, hostUserId: string, hostName: string): Promise<void> {
  if (!sessionId) return
  try {
    await fetch(`${AKWAN_API}/api/rooms/calls/${sessionId}`, {
      method: 'PATCH',
      headers: internalHeaders(),
      body: JSON.stringify({ hostId: hostUserId, hostName }),
      signal: AbortSignal.timeout(4000),
    })
  } catch {
    // قاعدة البيانات قد تكون متعثرة — الذاكرة مصدر الحقيقة الحي والسجل يُصحح فيمكنه
  }
}

/** إلغاء مؤقّت فترة السماح إن كان مجدولاً */
function clearHostGrace(room: CallRoomState): void {
  if (room.hostGraceTimer) {
    clearTimeout(room.hostGraceTimer)
    room.hostGraceTimer = null
  }
  room.hostLeftAt = null
}

/** ترتيب المرشحين للملكية: طاقم الغرفة أولاً، ثم الأقدم دخولاً، ثم userId للمطابقات
 *  (ترتيب حتمي متكرر — لا عشوائية ولا لجان) */
function pickHostCandidate(room: CallRoomState): CallPeer | null {
  const list = Array.from(room.peers.values())
  if (list.length === 0) return null
  list.sort((a, b) =>
    (b.staff ? 1 : 0) - (a.staff ? 1 : 0)
    || a.joinedAt - b.joinedAt
    || (a.userId < b.userId ? -1 : a.userId > b.userId ? 1 : 0),
  )
  return list[0]
}

/** النقل الرسمي: ذاكرة + قاعدة بيانات + بث + سجل خادمي — مسار واحد لا تكرار */
function transferHostTo(roomKey: string, room: CallRoomState, peer: CallPeer, reason: 'grace-expired' | 'same-user-socket'): void {
  clearHostGrace(room)
  room.host = { sid: peer.sid, userId: peer.userId, name: peer.userName }
  void updateSessionHost(room.sessionId, peer.userId, peer.userName)
  io.of('/').to(`call:${roomKey}`).emit('call:host', {
    roomKey,
    state: 'transferred',
    host: hostInfo(room),
    reason,
  })
  broadcastPeers(roomKey, room)
  console.log(`[host] ${roomKey}: انتقلت الملكية إلى ${peer.userName} (${peer.userId}) — السبب: ${reason}`)
}

/** مغادرة غرفة مكالمة: حذف المشارك، وعند آخر مغادرة يُختم سجل الجلسة وتُحذف الغرفة من الذاكرة.
 *  انقطاع المالك: فترة سماح ثم نقل رسمي — عودته خلالها تستعيد مقعده فوراً (لا مالكين اثنين) */
function leaveCallRoom(socket: Socket, roomKey: string) {
  const room = callRooms.get(roomKey)
  if (!room || !room.peers.has(socket.id)) return
  const uid = room.peers.get(socket.id)?.userId
  room.peers.delete(socket.id)
  socket.leave(`call:${roomKey}`)
  if (uid) {
    // لا نشاط مكالمة طالما المستخدم في غرفة مكالمة أخرى
    const stillInAny = Array.from(callRooms.values()).some((r) =>
      Array.from(r.peers.values()).some((p) => p.userId === uid),
    )
    if (!stillInAny) clearActivity(uid, 'IN_VOICE')
    if (!stillInAny) clearActivity(uid, 'IN_VIDEO')
  }
  if (room.peers.size === 0) {
    clearHostGrace(room)
    if (room.sessionId) void endCallSession(room.sessionId, room.maxPeers)
    callRooms.delete(roomKey)
    // المعاينة: آخر مشارك غادر — لا بث مباشر بعد الآن، ويُسقط المخبأ
    broadcastPreviewState(roomKey, false)
    const st = previewRooms.get(roomKey)
    if (st) {
      st.frame = null
      st.frameAt = 0
      if (st.subscribers.size === 0) previewRooms.delete(roomKey)
    }
    return
  }

  // ==== انقطاع المالك ====
  if (room.host && room.host.sid === socket.id) {
    // نفس المستخدم ما زال متصلاً بمقبس آخر (تبويب ثانٍ)؟ — الملكية تجلس معه فوراً بلا فترة سماح
    const sameUserPeer = Array.from(room.peers.values()).find((p) => p.userId === room.host!.userId)
    if (sameUserPeer) {
      transferHostTo(roomKey, room, sameUserPeer, 'same-user-socket')
    } else {
      // فترة سماح: عودة المالك خلالها تستعيد مقعده، وانقضاؤها تنقل الملكية للمرشح الأعلى
      room.hostLeftAt = Date.now()
      io.of('/').to(`call:${roomKey}`).emit('call:host', {
        roomKey,
        state: 'pending',
        graceMs: HOST_GRACE_MS,
        hostName: room.host.name,
      })
      console.log(`[host] ${roomKey}: المالك ${room.host.name} انقطع — فترة سماح ${HOST_GRACE_MS / 1000}ث قبل النقل`)
      room.hostGraceTimer = setTimeout(() => {
        room.hostGraceTimer = null
        // المالك عاد أثناء الانتظار؟ المؤقت وحده لا يكفي — نتحقق من الواقع قبل النقل
        if (room.host && room.hostLeftAt && !room.peers.has(room.host.sid)) {
          const candidate = pickHostCandidate(room)
          if (candidate) transferHostTo(roomKey, room, candidate, 'grace-expired')
        }
      }, HOST_GRACE_MS)
    }
  }
  broadcastPeers(roomKey, room)
}

/* ===================== قناة الرد الصوتي السريع (PTT) — غرف الاختبار النظري حصراً =====================
   لماذا وُجد: المختبر في غرفة الاختبار النظري يحتاج رد صوتي قصيراً فورياً على سؤال
   الأستاذ دون انضمام للمكالمة الجماعية ودون أن يسمعه بقية المختبرين — ضغط F2
   (أو الزر اللمسي) يتحدث، ورفع الإصبع يوقف الصوت فوراً ويغلق الميكروفون.
   الآلية: WebRTC أحادي الاتجاه (مختبر → أستاذ) عبر إشارات ptt:signal تمررها
   هذه الخدمة، والخصوصية مفروضة خادمياً هنا:
     1) الإشارة تمر حصراً بين المختبر المتحدث ومالك الغرفة (الأستاذ) — إشارة
        مختبر → مختبر مستحيلة بنيوياً (لا يُسمع رد لأحد غير الأستاذ)
     2) الدخول والبدء يعيدان التحقق خادمياً (mode 'ptt' عبر /api/rooms/authorize)
        — المالك هو الأستاذ الوحيد، والعضو المعتمد هو المختبر الوحيد
     3) الأستاذ غير متصل = لا ميكروفون أصلاً (يرفض الخادم ptt:start قبل أي طلب صلاحية)
     4) لا تسجيل ولا تخزين — الحالة في الذاكرة فقط وتموت بانقطاع المقبس
   مستقلة تماماً عن قناة call:* الجماعية — لا انضمام تلقائي ولا تضارب أحداث.
   ============================================================================ */

interface PttTeacher {
  sid: string
  userId: string
  userName: string
}
interface PttRoomState {
  teacher: PttTeacher | null // مالك الغرفة متصل بقناة الردود — شرط فتح الميكروفون
  talkers: Map<string, { userId: string; userName: string }> // socket.id → مختبر يتحدث الآن
}
const pttRooms = new Map<string, PttRoomState>()

const pttStateOf = (roomKey: string): PttRoomState => {
  let st = pttRooms.get(roomKey)
  if (!st) {
    st = { teacher: null, talkers: new Map() }
    pttRooms.set(roomKey, st)
  }
  return st
}

/** بث حالة توفر الأستاذ لكل من في قناة الردود — العميل يمنع الميكروفون دونها */
function broadcastPttState(roomKey: string): void {
  const st = pttRooms.get(roomKey)
  if (!st) return
  io.of('/').to(`ptt:${roomKey}`).emit('ptt:state', {
    roomKey,
    teacherOnline: Boolean(st.teacher),
    teacherName: st.teacher?.userName ?? null,
  })
}

/** تنظيف مقبس من قناة الردود (مغادرة صريحة أو انقطاع مفاجئ) */
function cleanupPttSocket(socket: Socket): void {
  const ptt = socket.data.ptt as { roomKey: string; isTeacher: boolean } | undefined
  if (!ptt) return
  const st = pttRooms.get(ptt.roomKey)
  if (!st) return
  if (ptt.isTeacher && st.teacher?.sid === socket.id) {
    st.teacher = null
    broadcastPttState(ptt.roomKey)
  }
  if (!ptt.isTeacher && st.talkers.delete(socket.id) && st.teacher) {
    // إخبار الأستاذ فوراً بأن المختبر توقف — يزيله من قائمة المتحدثين
    io.to(st.teacher.sid).emit('ptt:stopped', { from: socket.id })
  }
  if (!st.teacher && st.talkers.size === 0) pttRooms.delete(ptt.roomKey)
}

/* ===================== الاتصال: معالجات أحداث socket.io ===================== */

io.on('connection', (socket: Socket) => {
  // ==== التوثيق عند الاتصال: قيمة الجلسة الموقعة في handshake.auth.token ====
  // الهوية تُثبَّت مرة واحدة هنا وكل الأحداث تستخدمها — ما يرسله العميل داخل
  // الأحداث من userId/userName يُتجاهل كلياً (منع انتحال الهوية)
  const authToken = typeof socket.handshake?.auth?.token === 'string' ? socket.handshake.auth.token : ''
  const verifiedPromise: Promise<VerifiedUser | null> = authToken ? verifySession(authToken) : Promise.resolve(null)
  socket.data.verified = verifiedPromise

  /** انتظار التوثيق — الهوية الموثقة أو null (مقبس بلا جلسة صالحة) */
  const ensureVerified = async (): Promise<VerifiedUser | null> => {
    const u = (await verifiedPromise) as VerifiedUser | null
    return u && u.id ? u : null
  }

  /* ---- الدخول لغرفة دردشة ---- */

  // غرفة المستخدم الشخصية: قناة الدفع الفوري (إشعارات، تحديثات الاجتماعات، وكز)
  // تنضم بعد اكتمال التوثيق — مقابس غير موثقة لا تتلقى أي شيء
  verifiedPromise
    .then((u) => {
      if (u && u.id) {
        socket.join(`user:${u.id}`)
        // ==== محرك الحضور: تسجيل الجلسة الحية للمستخدم ====
        socket.data.liveUid = u.id
        markConnected(u.id, socket.id)
      }
    })
    .catch(() => undefined)

  /* ---- اشتراك الحضور اللحظي: نبض تغيّر لمن يملك المشاهد حق رؤيته فقط ---- */
  socket.on('presence:subscribe', async (data: { userIds?: unknown }) => {
    const viewer = await ensureVerified()
    if (!viewer) return
    const ids = Array.isArray(data?.userIds)
      ? data.userIds.filter((x): x is string => typeof x === 'string' && x.length >= 8).slice(0, 100)
      : []
    if (!ids.length) {
      presenceWatchers.delete(socket.id)
      return
    }
    // فلترة خصوصية خادمية: المحظور والمخفي والمجهول لا نبضات لهم — عبر API داخلية
    let allowed: string[] = []
    try {
      const res = await fetch(`${AKWAN_API}/api/contact/presence-allowed`, {
        method: 'POST',
        headers: internalHeaders(),
        body: JSON.stringify({ viewerId: viewer.id, userIds: ids }),
        signal: AbortSignal.timeout(4000),
      })
      if (res.ok) {
        const d = (await res.json()) as { allowed?: string[] }
        allowed = Array.isArray(d.allowed) ? d.allowed : []
      }
    } catch { /* فشل الفلترة = لا اشتراك (افتراضي آمن) */ }
    presenceWatchers.set(socket.id, { viewerId: viewer.id, userIds: new Set(allowed) })
    // نبضة فورية للمعرفات المسموحة — الواجهة تجلب اللقطة المخصصة عند استلامها
    const now = Date.now()
    for (const uid of allowed) {
      io.of('/').to(socket.id).emit('presence:poke', { userId: uid, at: now })
    }
  })

  socket.on('presence:unsubscribe', () => {
    presenceWatchers.delete(socket.id)
  })

  socket.on('join', async (data: { roomKey?: string }) => {
    const user = await ensureVerified()
    if (!user) {
      socket.emit('room-error', { message: 'الجلسة غير موثقة — أعد تحميل الصفحة لتسجيل الدخول' })
      return
    }
    const roomKey =
      typeof data?.roomKey === 'string' && CHAT_KEY_RE.test(data.roomKey.trim())
        ? data.roomKey.trim()
        : ''
    if (!roomKey) {
      // لا غرفة افتراضية بعد إلغاء غرفة community الموحدة — مفتاح غرفة صالح مطلوب دائماً
      socket.emit('room-error', { message: 'مفتاح غرفة صالح مطلوب — غرفة المحادثة العامة الموحدة أُلغيت' })
      return
    }
    // صلاحية الغرفة خادمياً — العضوية الفعلية وخصوصية كل غرفة تُفرض عبر مصفوفة الصلاحيات
    const authz = await authorizeRoom(user.id, roomKey, 'chat')
    if (!authz.ok) {
      socket.emit('room-error', { message: authz.message || 'غير مصرّح لك بدخول هذه الغرفة' })
      return
    }
    presence.set(socket.id, { user, chatRoom: roomKey })
    socket.join(`chat:${roomKey}`)
    const sys = systemMessage(roomKey, `انضم ${user.name} إلى الغرفة`)
    io.of('/').to(`chat:${roomKey}`).emit('chat:message', sys)
    emitUsers(roomKey)
  })

  /* ---- رسالة دردشة داخل غرفة محددة ---- */

  socket.on('chat:send', async (data: { content?: string; roomKey?: string; attachment?: string }) => {
    const who = presence.get(socket.id)
    const content = typeof data?.content === 'string' ? data.content.trim().slice(0, 4000) : ''
    // المرفق: JSON نصي صارم الصياغة {name,size,kind,url} — url من مسار الرفع العام حصراً
    let attachment: string | undefined
    if (typeof data?.attachment === 'string' && data.attachment.length > 0 && data.attachment.length <= 2048) {
      try {
        const a = JSON.parse(data.attachment) as Record<string, unknown>
        const url = typeof a.url === 'string' ? a.url : ''
        const name = typeof a.name === 'string' ? a.name.slice(0, 200) : ''
        const kind = typeof a.kind === 'string' ? a.kind.slice(0, 20) : 'file'
        const size = typeof a.size === 'number' && Number.isFinite(a.size) ? Math.max(0, Math.min(a.size, 2 * 1024 * 1024 * 1024)) : 0
        if (url.startsWith('/uploads/') && name) {
          attachment = JSON.stringify({ name, size, kind, url })
        }
      } catch {
        attachment = undefined
      }
    }
    if (!who || (!content && !attachment)) return
    const roomKey =
      typeof data?.roomKey === 'string' && CHAT_KEY_RE.test(data.roomKey.trim())
        ? data.roomKey.trim()
        : who.chatRoom
    // إعادة التحقق عند كل إرسال — حماية الغرف المغلقة من أي تسلل بعد الدخول
    // وضع 'chat-send' لكل الغرف: بوابة الإرسال (الكتم/الصلاحية/الخطوط للخاصة)
    // تنطبق على المحادثات الخاصة وغرف النقاش المستقلة معاً — والقراءة لا تتأثر
    const authz = await authorizeRoom(who.user.id, roomKey, 'chat-send')
    if (!authz.ok) {
      socket.emit('room-error', { message: authz.message || 'غير مصرّح لك بالإرسال في هذه الغرفة' })
      return
    }

    // ==== نشاط «في محادثة» للمحادثات الخاصة: الطرفان يظهران في محادثة (بلا أي تفاصيل) ====
    if (roomKey.startsWith('shared-pv-')) {
      const pairIds = roomKey.slice('shared-pv-'.length).split('-').filter((p) => /^c[a-z0-9]{20,}$/.test(p))
      if (pairIds.length === 2) {
        for (const pid of pairIds) {
          if ((liveUsers.get(pid)?.sockets.size ?? 0) > 0) setActivity(pid, 'IN_CHAT', CHAT_ACTIVITY_TTL)
        }
      }
    }

    const msg: ChatMessage = {
      id: localId(),
      roomId: roomKey,
      senderId: who.user.id,
      senderName: who.user.name,
      content,
      kind: 'user',
      createdAt: new Date().toISOString(),
      ...(attachment ? { attachment } : {}),
    }
    // الحفظ الدائم عبر API أولاً (المحادثات المغلقة تُخزن مشفرة هناك) ثم البث للمشتركين المصرح لهم
    msg.persisted = await persistMessage(msg)
    io.of('/').to(`chat:${roomKey}`).emit('chat:message', msg)
  })

  socket.on('typing', (data: { roomKey?: string }) => {
    const who = presence.get(socket.id)
    if (!who) return
    const roomKey =
      typeof data?.roomKey === 'string' && CHAT_KEY_RE.test(data.roomKey.trim())
        ? data.roomKey.trim()
        : who.chatRoom
    socket.to(`chat:${roomKey}`).emit('typing', { userId: who.user.id, userName: who.user.name })
  })

  /* ---- مكالمة (فيديو أو صوت): الانضمام — بعد توثيق الهوية والتحقق من صلاحية الغرفة ---- */

  socket.on('call:join', async (data: Record<string, unknown>) => {
    const user = await ensureVerified()
    if (!user) {
      socket.emit('call:error', { message: 'الجلسة غير موثقة — أعد تحميل الصفحة لتسجيل الدخول' })
      return
    }
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey.trim() : ''
    if (!CALL_KEY_RE.test(roomKey)) {
      socket.emit('call:error', { message: 'غرفة المكالمة غير صالحة' })
      return
    }
    // مفتاح المكالمة الجماعية (إن أدخله صاحبه) — يُستخدم لفتح غرف المكالمات المحمية
    const groupKey = typeof data?.groupKey === 'string' ? data.groupKey.trim().toUpperCase() : ''
    const authz = await authorizeRoom(user.id, roomKey, 'call', groupKey || undefined)
    if (!authz.ok) {
      socket.emit('call:error', { code: authz.code || 'FORBIDDEN', message: authz.message || 'غير مصرّح لك بالانضمام لهذه المكالمة' })
      return
    }

    const title = typeof data?.title === 'string' && data.title.trim() ? data.title.trim().slice(0, 200) : null
    const meetingId = typeof data?.meetingId === 'string' && data.meetingId.trim() ? data.meetingId.trim().slice(0, 64) : null
    const voiceOnly = data?.voiceOnly === true

    let room = callRooms.get(roomKey)
    const isFirst = !room
    if (!room) {
      room = { peers: new Map(), maxPeers: 0, sessionId: null, title, meetingId, host: null, hostLeftAt: null, hostGraceTimer: null }
      callRooms.set(roomKey, room)
    }
    if (!room.peers.has(socket.id) && room.peers.size >= MAX_CALL_PEERS) {
      socket.emit('call:error', { message: `غرفة المكالمة ممتلئة (الحد الأقصى ${MAX_CALL_PEERS} مشاركاً)` })
      return
    }

    if (isFirst) {
      // أول من يفتح الغرفة (بعد نجاح الصلاحية) يصبح مضيف الجلسة ويُسجَّل السجل في قاعدة البيانات
      room.sessionId = await createCallSession(roomKey, user.id, user.name, title, meetingId)
    }

    // ==== الملكية: من يملكها الآن؟ ====
    // عودة المالك نفسه (انقطاع ثم عودة خلال فترة السماح): يستعيد مقعده فوراً
    // ويُلغى مؤقت النقل — لا مالكين اثنين أبداً (userId هو المرجع لا المقبس العابر)
    // غرفة بلا مالك (بعد نقل سابق ومغادرة المالك الجديد): أول واصل يصبح المالك
    // مالك قائم آخر: مشارك عادي — الملكية المنقولة نهائية لا يستعيدها عائد قديم
    let becameHost = false
    if (!room.host) {
      becameHost = true
    } else if (room.host.userId === user.id) {
      clearHostGrace(room)
      room.host = { sid: socket.id, userId: user.id, name: user.name }
      becameHost = true
      io.of('/').to(`call:${roomKey}`).emit('call:host', {
        roomKey,
        state: 'reclaimed',
        host: hostInfo(room),
      })
      console.log(`[host] ${roomKey}: المالك ${user.name} عاد واستعاد مقعده خلال فترة السماح`)
    }

    room.peers.set(socket.id, {
      userId: user.id,
      userName: user.name,
      // نظام صلاحيات الأعضاء: أقفال الوسائط تفرض خادمياً عند الدخول —
      // الميكروفون المكتوم إدارياً يدخل مكتوماً والكاميرا المحجوبة تدخل مطفأة
      muted: authz.call?.micLocked === true,
      camOff: voiceOnly || authz.call?.camBlocked === true, // مكالمة صوتية = لا كاميرا
      sharing: false,
      recording: false,
      voiceOnly,
      handUp: false,
      handAt: 0,
      joinedAt: Date.now(),
      // علم الطاقم من بوابة الصلاحيات — أساس أولوية الترشيح عند نقل الملكية
      staff: authz.staff === true,
    })
    // المالك الجديد رسمياً — غرفة فُتحت أول مرة أو بلا مالك بعد نقل سابق
    if (becameHost && room.host?.userId !== user.id) {
      room.host = { sid: socket.id, userId: user.id, name: user.name }
      console.log(`[host] ${roomKey}: ${user.name} (${user.id}) مالك الجلسة — sessionId: ${room.sessionId ?? 'بلا سجل'}`)
    }
    // حفظ أقفال هذا المقبس لفرضها في كل تحديث حالة لاحق (كتم/كاميرا/مشاركة)
    socket.data.callFlags = authz.call ?? null
    // ضيف دخل بمفتاح مكالمة صالح — مشاركته تتبع صلاحية دخوله ولا تُعاد فحصها لاحقاً
    socket.data.callGroupKey = groupKey || null
    // ==== نشاط الحضور: في مكالمة صوتية/فيديو — يظهر لحظياً لمن يملك رؤية الحالة ====
    setActivity(user.id, voiceOnly ? 'IN_VOICE' : 'IN_VIDEO', CALL_ACTIVITY_SAFETY_TTL)
    // تتبّع أقصى عدد مشاركين خلال الجلسة ليُسجّل كـ participantCount عند ختمها
    room.maxPeers = Math.max(room.maxPeers, room.peers.size)
    socket.join(`call:${roomKey}`)
    // المعاينة: بدأ البث المباشر للغرفة — بطاقات المشاهدين تتحول إلى وضع «مباشر» فوراً
    if (isFirst) broadcastPreviewState(roomKey, true)

    socket.emit('call:joined', {
      roomKey,
      yourId: socket.id,
      sessionId: room.sessionId,
      peers: peersList(room),
      // المالك الرسمي الحي — العميل يعرضه ويعرف صاحب زر التسجيل من الخادم لا من ادعاء
      host: hostInfo(room),
      // علم العميل: أزرار الميكروفون/الكاميرا/المشاركة تعطل حين تكون مقفلة خادمياً
      yourFlags: authz.call ?? null,
    })
    broadcastPeers(roomKey, room)
  })

  /* ---- مكالمة: حالة الوسائط (كتم/كاميرا/مشاركة) ----
     نظام صلاحيات الأعضاء: أقفال الإدارة تُفرض خادمياً هنا — محاولة فتح
     ميكروفون/كاميرا مقفلة أو مشاركة شاشة بلا صلاحية تُرفض ويُبلغ المرسل */

  socket.on('call:media', async (data: Record<string, unknown>) => {
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey : ''
    const room = callRooms.get(roomKey)
    const peer = room?.peers.get(socket.id)
    if (!room || !peer) return
    const flags = (socket.data.callFlags ?? null) as { micLocked: boolean; camBlocked: boolean; shareBlocked: boolean } | null
    // فتح الميكروفون مقفل إدارياً؟ يُرفض ويُبلغ صاحبه — الكتم يبقى كما هو
    if (data.muted === false && flags?.micLocked) {
      socket.emit('call:error', { code: 'MIC_LOCKED', message: 'الميكروفون مكتوم بإدارة الغرفة' })
      return
    }
    // فتح الكاميرا محجوبة إدارياً؟ يُرفض — الكاميرا إعداد مستقل عن الصوت
    if (data.camOff === false && (flags?.camBlocked || peer.voiceOnly)) {
      socket.emit('call:error', { code: 'CAM_BLOCKED', message: 'الكاميرا معطلة بإدارة الغرفة' })
      return
    }
    // بدء مشاركة الشاشة: فحص لحظي حيّ لصلاحية المشاركة عند لحظة المشاركة نفسها —
    // لا نثق بالعلم المخزّن عند الانضمام حتى يعمل منح الصلاحية أثناء المكالمة
    // فوراً من لوحة الصلاحيات دون خروج ودخول (والخادم يبقى الحارس الموحّد)
    if (data.sharing === true && socket.data.shareAuthed !== true) {
      if (!socket.data.callGroupKey) {
        // مكالمات الغرف المشتركة والتجربة — بوابة الصلاحيات الحية تقرر الآن
        const authz = await authorizeRoom(peer.userId, roomKey, 'screen')
        if (!authz.ok) {
          socket.emit('call:error', { code: 'SHARE_BLOCKED', message: authz.message || 'مشاركة الشاشة غير مسموحة لك في هذه الغرفة' })
          return
        }
        // الصلاحية مؤكدة لحظياً — يُحدّث العلم المخزّن ويُعتمد لبقية هذه المشاركة
        if (flags) flags.shareBlocked = false
        socket.data.shareAuthed = true
      } else {
        // مكالمات الاجتماعات الجماعية بمفتاح صالح — المشاركة متاحة للمشاركين المعتمدين
        socket.data.shareAuthed = true
      }
    }
    if (data.sharing === false) socket.data.shareAuthed = false
    if (typeof data.muted === 'boolean') peer.muted = data.muted
    if (typeof data.camOff === 'boolean') peer.camOff = data.camOff
    if (typeof data.sharing === 'boolean') peer.sharing = data.sharing
    // علم التسجيل الصريح — يمرر كما هو ويصل في القائمة لكل من دخل لاحقاً أيضاً
    if (typeof data.recording === 'boolean') peer.recording = data.recording
    broadcastPeers(roomKey, room)
  })

  /* ---- مكالمة: رفع/خفض اليد داخل المكالمة ----
     يبقى ظاهراً لكل المشاركين حتى خفضه صاحبه (طلب التحدث الدائم لا إيموجي عابر).
     يُبث عبر قائمة الأقران فيصل للمتأخرين أيضاً، وحدث لحظي مستقل للتنبيه الفوري. */

  socket.on('call:hand', (data: Record<string, unknown>) => {
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey : ''
    const room = callRooms.get(roomKey)
    const peer = room?.peers.get(socket.id)
    if (!room || !peer) return
    const up = data.up === true
    peer.handUp = up
    peer.handAt = up ? Date.now() : 0
    broadcastPeers(roomKey, room)
    // تنبيه لحظي مستقل — يظهر إشعار واضح للطاقم والآخرين عند الرفع
    io.of('/').to(`call:${roomKey}`).emit('call:hand', {
      roomKey,
      sid: socket.id,
      userId: peer.userId,
      userName: peer.userName,
      up,
    })
  })

  /* ---- مكالمة: تفاعلات وإيموجي عابرة ----
     تظهر لفترة قصيرة داخل مساحة المكالمة ثم تختفي تلقائياً — رموز مخصصة من
     قائمة بيضاء فقط، ولا تُحفظ ولا تُحتفظ بها بعد البث. */

  const REACTION_IDS = ['clap', 'laugh', 'like', 'approve', 'reject', 'wow', 'love', 'wave']

  socket.on('call:reaction', (data: Record<string, unknown>) => {
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey : ''
    const room = callRooms.get(roomKey)
    const peer = room?.peers.get(socket.id)
    if (!room || !peer) return
    const emoji = typeof data?.emoji === 'string' ? data.emoji : ''
    if (!REACTION_IDS.includes(emoji)) return
    io.of('/').to(`call:${roomKey}`).emit('call:reaction', {
      roomKey,
      sid: socket.id,
      userName: peer.userName,
      emoji,
    })
  })

  /* ---- مكالمة: تمرير إشارات SDP/ICE بين مشاركين ---- */

  socket.on('call:signal', (data: Record<string, unknown>) => {
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey : ''
    const room = callRooms.get(roomKey)
    if (!room || !room.peers.has(socket.id)) return
    const to = typeof data?.to === 'string' ? data.to : ''
    if (!to || to === socket.id || !room.peers.has(to)) return
    const kind = typeof data.kind === 'string' ? data.kind : ''
    if (!['offer', 'answer', 'ice'].includes(kind)) return
    io.to(to).emit('call:signal', { from: socket.id, kind, payload: data.payload })
  })

  /* ---- مكالمة: المغادرة ---- */

  socket.on('call:leave', (data: Record<string, unknown>) => {
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey : ''
    if (roomKey) leaveCallRoom(socket, roomKey)
  })

  /* ===================== قناة المعاينة الحية على البطاقات (preview:*) ===================== */

  // اشتراك المشاهد: توثيق + صلاحية وضع 'preview' ثم الانضمام لغرفة البث وإرسال آخر إطار مخبأ
  socket.on('preview:subscribe', async (data: Record<string, unknown>) => {
    const user = await ensureVerified()
    if (!user) return
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey.trim() : ''
    if (!roomKey || !PREVIEW_KEY_RE.test(roomKey) || roomKey.startsWith('shared-pv-')) return
    const authz = await authorizeRoom(user.id, roomKey, 'preview')
    if (!authz.ok) {
      socket.emit('preview:state', { roomKey, live: false })
      return
    }
    const st = previewRoom(roomKey)
    st.subscribers.add(socket.id)
    socket.join(`preview:${roomKey}`)
    // آخر إطار صالح (عمره أقل من 10 ثوان) يصل فوراً — لا وميض فارغ عند التمرير فوق البطاقة
    if (st.frame && Date.now() - st.frameAt < 10_000) {
      socket.emit('preview:frame', { roomKey, frame: st.frame })
    }
  })

  socket.on('preview:unsubscribe', (data: Record<string, unknown>) => {
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey.trim() : ''
    if (!roomKey) return
    socket.leave(`preview:${roomKey}`)
    const st = previewRooms.get(roomKey)
    if (!st) return
    st.subscribers.delete(socket.id)
    if (st.subscribers.size === 0) previewRooms.delete(roomKey)
  })

  // إطار المعاينة من طرف داخل المكالمة فعلاً — لا يُقبل من غريب ولا يُرحّل بلا مشاهد
  socket.on('preview:frame', (data: Record<string, unknown>) => {
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey.trim() : ''
    const frame = typeof data?.frame === 'string' ? data.frame : ''
    if (!roomKey || !PREVIEW_KEY_RE.test(roomKey) || roomKey.startsWith('shared-pv-')) return
    // المرسل طرف في المكالمة الحية حصراً — خارجها لا وجود لمصدر معاينة مشروع
    const callRoom = callRooms.get(roomKey)
    if (!callRoom || !callRoom.peers.has(socket.id)) return
    if (!frame.startsWith('data:image/jpeg;base64,') || frame.length > PREVIEW_FRAME_MAX) return
    const st = previewRooms.get(roomKey)
    // بلا مشاهد: تخزين الأخير فقط إن وُجدت غرفة قائمة، وبلا ترحيل — حفظ الموارد
    if (!st || st.subscribers.size === 0) return
    st.frame = frame
    st.frameAt = Date.now()
    const now = Date.now()
    if (now - st.lastRelayAt < PREVIEW_RELAY_MIN_MS) return // خنق خادمي لكل غرفة
    st.lastRelayAt = now
    io.of('/').to(`preview:${roomKey}`).emit('preview:frame', { roomKey, frame })
  })

  /* ===================== قناة الرد الصوتي السريع (غرف الاختبار النظري حصراً) ===================== */

  // دخول قناة الردود: العضو المعتمد أو المالك (الأستاذ) — يبث للقناة حالة توفر الأستاذ
  socket.on('ptt:join', async (data: Record<string, unknown>) => {
    const user = await ensureVerified()
    if (!user) {
      socket.emit('ptt:error', { message: 'الجلسة غير موثقة — أعد تحميل الصفحة لتسجيل الدخول' })
      return
    }
    const roomKey = typeof data?.roomKey === 'string' ? data.roomKey.trim() : ''
    // القناة حصراً لغرف المستقلين shared-<id> — لا اجتماعات ولا ورشات ولا محادثات خاصة
    if (!roomKey || !CHAT_KEY_RE.test(roomKey) || roomKey.startsWith('shared-pv-')) {
      socket.emit('ptt:error', { message: 'قناة الرد الصوتي خاصة بغرف الاختبار النظري المستقلة فقط' })
      return
    }
    const authz = await authorizeRoom(user.id, roomKey, 'ptt')
    if (!authz.ok) {
      socket.emit('ptt:error', { message: authz.message || 'غير مصرّح لك بقناة الرد الصوتي' })
      return
    }
    const isTeacher = authz.ptt?.isTeacher === true
    socket.data.ptt = { roomKey, isTeacher }
    socket.join(`ptt:${roomKey}`)
    const st = pttStateOf(roomKey)
    if (isTeacher) st.teacher = { sid: socket.id, userId: user.id, userName: user.name }
    socket.emit('ptt:joined', { roomKey, isTeacher })
    broadcastPttState(roomKey)
  })

  // ضغطة المختبر: طلب فتح الميكروفون — يرفض خادمياً إن كان الأستاذ غير متصل
  // (لا يطلب العميل الصلاحية أصلاً في هذه الحالة) وإن لم يكن عضواً قائماً
  socket.on('ptt:start', async () => {
    const user = await ensureVerified()
    const p = socket.data.ptt as { roomKey: string; isTeacher: boolean } | undefined
    if (!user || !p) {
      socket.emit('ptt:error', { message: 'انضم لقناة الردود أولاً ثم حاول مجدداً' })
      return
    }
    // الأستاذ لا يتحدث عبر هذه القناة — هو المستقبِل الوحيد للصوت
    if (p.isTeacher) {
      socket.emit('ptt:error', { message: 'أنت الأستاذ المشرف — القناة لردود المختبرين إليك' })
      return
    }
    const st = pttRooms.get(p.roomKey)
    if (!st || !st.teacher) {
      socket.emit('ptt:error', { code: 'TEACHER_OFFLINE', message: 'الأستاذ غير متصل الآن لاستقبال الرد — لم يُفتح الميكروفون' })
      return
    }
    // إعادة التحقق خادمياً عند كل ضغطة — لا تسلل بعد الدخول (حظر/إيقاف/إخراج لحظي يُطبّق)
    const authz = await authorizeRoom(user.id, p.roomKey, 'ptt')
    if (!authz.ok) {
      socket.emit('ptt:error', { message: authz.message || 'غير مصرّح لك بقناة الرد الصوتي' })
      return
    }
    st.talkers.set(socket.id, { userId: user.id, userName: user.name })
    io.to(st.teacher.sid).emit('ptt:talking', { from: socket.id, userId: user.id, userName: user.name, roomKey: p.roomKey })
    socket.emit('ptt:started', { roomKey: p.roomKey, teacher: { sid: st.teacher.sid, name: st.teacher.userName } })
  })

  // رفع الإصبع: إيقاف فوري — يُبلغ الأستاذ لحظياً ليزيل المختبر من قائمة المتحدثين
  socket.on('ptt:stop', () => {
    const p = socket.data.ptt as { roomKey: string; isTeacher: boolean } | undefined
    if (!p || p.isTeacher) return
    const st = pttRooms.get(p.roomKey)
    if (!st) return
    if (st.talkers.delete(socket.id) && st.teacher) {
      io.to(st.teacher.sid).emit('ptt:stopped', { from: socket.id })
    }
  })

  // تمرير إشارات WebRTC — حصراً بين المختبر المتحدث والأستاذ:
  // مختبر → مختبر مستحيلة خادمياً (أساس الخصوصية: لا يسمع أحد غير الأستاذ)
  socket.on('ptt:signal', (data: Record<string, unknown>) => {
    const p = socket.data.ptt as { roomKey: string; isTeacher: boolean } | undefined
    if (!p) return
    const st = pttRooms.get(p.roomKey)
    if (!st || !st.teacher) return
    const to = typeof data?.to === 'string' ? data.to : ''
    const kind = typeof data?.kind === 'string' ? data.kind : ''
    if (!['offer', 'answer', 'ice'].includes(kind)) return
    if (!to || to === socket.id) return
    const from = socket.id
    // قاعدة العزل الوحيدة المسموحة:
    //  - المختبر المتحدث يرسل عرضه/ICE إلى الأستاذ حصراً
    //  - الأستاذ يجيب/يرسل ICE إلى مختبر يتحدث الآن حصراً
    const allowed = p.isTeacher ? st.talkers.has(to) : to === st.teacher.sid
    if (!allowed) return
    io.to(to).emit('ptt:signal', { from, kind, payload: data.payload })
  })

  /* ---- الانقطاع ---- */

  socket.on('disconnect', () => {
    const who = presence.get(socket.id)
    if (who) {
      presence.delete(socket.id)
      const sys = systemMessage(who.chatRoom, `غادر ${who.user.name} الغرفة`)
      io.of('/').to(`chat:${who.chatRoom}`).emit('chat:message', sys)
      emitUsers(who.chatRoom)
    }
    // ==== محرك الحضور: إزالة الجلسة الحية + نبض انقطاع + تنظيف الاشتراكات ====
    const liveUid = typeof socket.data.liveUid === 'string' ? socket.data.liveUid : null
    if (liveUid) markDisconnected(liveUid, socket.id)
    presenceWatchers.delete(socket.id)
    // قناة المعاينة: تنظيف اشتراك هذا المقبس من كل غرف المعاينة
    for (const [roomKey, st] of Array.from(previewRooms.entries())) {
      if (st.subscribers.delete(socket.id) && st.subscribers.size === 0) previewRooms.delete(roomKey)
    }
    // قناة الرد الصوتي: تنظيف الأستاذ/المتحدث المقطوع اتصاله فوراً
    cleanupPttSocket(socket)
    // الانقطاع المفاجئ: يُعدّ تلقائياً مغادرة لكل غرف المكالمات التي كان فيها
    for (const roomKey of Array.from(callRooms.keys())) {
      leaveCallRoom(socket, roomKey)
    }
  })

  socket.on('error', (err) => console.error(`[socket ${socket.id}]`, err))
})

httpServer.listen(PORT, () => {
  console.log(`[akwan-rooms-chat] خدمة الإشارات (دردشة متعددة الغرف + مكالمات فيديو وصوت — توثيق وصلاحيات خادمية) تعمل على المنفذ ${PORT}`)
  console.log(`[akwan-rooms-chat] قناة الدفع الداخلية + غرف المستخدمين + مجدول الصيانة تعمل على المنفذ ${EMIT_PORT} (داخلي)`)
  // جولة تعويض فورية عند الإقلاع — لا تضيع عمليات الأرشفة بعد توقف الخادم
  void runMaintenanceTick()
  const maintenanceTimer = setInterval(() => void runMaintenanceTick(), 30_000)
  maintenanceTimer.unref?.()
})

// إيقاف نظيف عند إشارات إنهاء العملية (SIGTERM/SIGINT)
process.on('SIGTERM', () => {
  httpServer.close(() => process.exit(0))
})
process.on('SIGINT', () => {
  httpServer.close(() => process.exit(0))
})
