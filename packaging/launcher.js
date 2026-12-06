/* ============================================================================
   launcher.js — مشغّل أكوان المحلي (Windows / macOS / Linux)
   ----------------------------------------------------------------------------
   لماذا وُجد: داخل الحزمة المثبّتة لا يوجد بوابة Caddy ولا خدمة socket.io
   مستقلة بالخلفية — هذا المشغّل يقوم بدورها: يهيئ قاعدة البيانات في أول تشغيل،
   يشغّل البوابة (gateway/Caddyfile) وخدمة الغرف الفورية (realtime) وخادم
   أكوان (app/server.js) في نافذة واحدة، ثم يفتح المتصفح تلقائياً.
   التشغيل: runtime\node.exe launcher.js   (هذا ما يفعله الاختصار على سطح المكتب)
   الإيقاف: إغلاق نافذة التشغيل (Ctrl+C) — يوقف كل الخدمات المشتقة.
   ========================================================================== */
'use strict';

const { spawn } = require('child_process');
const http = require('http');
const path = require('path');
const fs = require('fs');

const ROOT = __dirname;
const IS_WIN = process.platform === 'win32';
const NODE_EXE = process.execPath; // نسخة node المرفقة داخل runtime/ هي من يشغّل هذا الملف

// الملفات والمجلدات الأساسية داخل الحزمة
const CADDY_EXE = path.join(ROOT, 'runtime', IS_WIN ? 'caddy.exe' : 'caddy');
const CADDY_CONFIG = path.join(ROOT, 'gateway', 'Caddyfile');
const REALTIME_ENTRY = path.join(ROOT, 'realtime', 'index.ts');
const SERVER_ENTRY = path.join(ROOT, 'app', 'server.js');
const BUNDLE_DB = path.join(ROOT, 'bundle', 'akwan.db');
const DATA_DIR = path.join(ROOT, 'data');
const DB_PATH = path.join(DATA_DIR, 'akwan.db');

const APP_PORT = 3000;   // خادم أكوان — نفس إعدادات المشروع الأصلية
const GATEWAY_PORT = 81; // بوابة Caddy — نفس إعدادات المشروع الأصلية

const children = [];
let shuttingDown = false;

function log(tag, msg) {
  const now = new Date().toTimeString().slice(0, 8);
  console.log(`[${now}] [${tag}] ${msg}`);
}

/* 1) تهيئة قاعدة البيانات في أول تشغيل: نسخ قاعدة البيانات التجريبية إلى data/ */
function ensureDatabase() {
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_PATH)) {
    if (fs.existsSync(BUNDLE_DB)) {
      fs.copyFileSync(BUNDLE_DB, DB_PATH);
      log('setup', 'First run: demo database copied to data/akwan.db');
    } else {
      log('setup', 'First run: empty database will be created by the app');
    }
  } else {
    log('setup', 'Existing database found — keeping user data');
  }
}

/* 2) عناوين الاتصال: مسار مطلق مضغوط بالتنسيق القياسي (file:C:/...) */
function databaseUrl() {
  const forward = DB_PATH.split(path.sep).join('/');
  // encodeURI يحوّل المسافات والحروف العربية إلى %XX — الصيغة المقبولة من Prisma
  return 'file:' + encodeURI(forward);
}

/* 3) تشغيل عملية وربط مخارجها بلون وسمة */
function startProcess(tag, cmd, args, options, color) {
  const child = spawn(cmd, args, Object.assign(
    { stdio: ['ignore', 'pipe', 'pipe'], windowsHide: true, env: process.env },
    options || {}
  ));
  child._tag = tag;
  child.stdout.setEncoding('utf8');
  child.stderr.setEncoding('utf8');
  const forward = (src, isErr) => {
    let buf = '';
    src.on('data', (chunk) => {
      buf += chunk;
      let idx;
      while ((idx = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, idx);
        buf = buf.slice(idx + 1);
        if (line.trim()) console.log(`${color}[${tag}]\x1b[0m ${line}`);
      }
    });
  };
  forward(child.stdout, false);
  forward(child.stderr, true);
  child.on('exit', (code, signal) => {
    if (!shuttingDown) log(tag, `process exited (code=${code} signal=${signal})`);
  });
  children.push(child);
  return child;
}

function killAll() {
  shuttingDown = true;
  for (const child of children) {
    try {
      if (IS_WIN) spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { windowsHide: true });
      else child.kill('SIGTERM');
    } catch (_) { /* تجاهل */ }
  }
}

/* 4) انتظار جاهزية خادم أكوان ثم فتح المتصفح */
function openBrowserWhenReady() {
  const started = Date.now();
  const timer = setInterval(() => {
    const req = http.get({ host: '127.0.0.1', port: APP_PORT, path: '/', timeout: 1500 }, (res) => {
      clearInterval(timer);
      res.resume();
      log('launcher', `AKWAN is ready on http://localhost:${GATEWAY_PORT} — opening browser...`);
      const open = IS_WIN
        ? spawn('cmd.exe', ['/c', 'start', '', `http://localhost:${GATEWAY_PORT}`], { windowsHide: true, detached: true, stdio: 'ignore' })
        : spawn(IS_WIN ? 'cmd' : 'xdg-open', [IS_WIN ? '/c start' : `http://localhost:${GATEWAY_PORT}`], { stdio: 'ignore', detached: true });
      open.unref();
    });
    req.on('error', () => {
      if (Date.now() - started > 90000) {
        clearInterval(timer);
        log('launcher', 'Server did not respond within 90s — check the logs above');
      }
    });
    req.on('timeout', () => req.destroy());
  }, 1200);
}

/* ── نقطة البداية ─────────────────────────────────────────────────────────── */
console.log('\x1b[2m');
console.log('  ============================================================');
console.log('   AKWAN  —  ' + '\u0623\u0643\u0648\u0627\u0646' + '  |  Local Runtime');
console.log('   Gateway :81  ->  App :3000  +  Realtime :3003');
console.log('  ============================================================');
console.log('\x1b[0m');

ensureDatabase();
process.env.NODE_ENV = 'production';
process.env.PORT = String(APP_PORT);
process.env.NEXT_TELEMETRY_DISABLED = '1';
process.env.DATABASE_URL = databaseUrl();
log('setup', `DATABASE_URL=${process.env.DATABASE_URL}`);

// البوابة — نفس ملف إعدادات المشروع الأصلي (توجيه XTransformPort + الواجهة)
startProcess('gateway', CADDY_EXE, ["run", "--config", CADDY_CONFIG, "--adapter", "caddyfile"], { cwd: path.dirname(CADDY_CONFIG) }, '\x1b[36m');

// خدمة الغرف الفورية (socket.io) — Node 24 يشغّل TypeScript مباشرة
startProcess('realtime', NODE_EXE, ['--no-warnings', REALTIME_ENTRY], { cwd: path.dirname(REALTIME_ENTRY) }, '\x1b[35m');

// خادم أكوان (نسخة الإنتاج المستقلة)
startProcess('server', NODE_EXE, [SERVER_ENTRY], { cwd: path.join(ROOT, 'app') }, '\x1b[33m');

openBrowserWhenReady();

process.on('SIGINT', () => { log('launcher', 'Shutting down (Ctrl+C)...'); killAll(); setTimeout(() => process.exit(0), 800); });
process.on('SIGTERM', () => { killAll(); setTimeout(() => process.exit(0), 800); });

// إن خرج الخادم الرئيسي نهائياً — أوقف الباقي وأغلق
const serverChild = children[children.length - 1];
serverChild.on('exit', (code) => {
  if (!shuttingDown) {
    log('launcher', 'App server stopped — stopping all services. Press any key / reopen the shortcut to start again.');
    killAll();
    setTimeout(() => process.exit(code || 0), 800);
  }
});
