#!/usr/bin/env bash
# ============================================================================
# make-installer.sh — خط إنتاج حزمة أكوان المحلية (Installer + Portable + Source)
# ----------------------------------------------------------------------------
# ينتج ثلاثة ملفات داخل deliverables/ :
#   1) AKWAN-Setup.exe      مثبّت NSIS: يثبّت في %LOCALAPPDATA%\Programs\AKWAN
#                           وينشئ اختصار سطح المكتب بأيقونة أكوان + قائمة ابدأ + إزالة تثبيت
#   2) AKWAN-Portable.zip   نفس الحزمة مضغوطة — تشغيل مباشر دون تثبيت
#   3) AKWAN-Source.zip     الكود المصدري الكامل + دليل التشغيل المحلي RUN-LOCALLY.md
#
# المتطلبات على حاسوب البناء: rsync, bun (أو node), makensis (NSIS 3.x),
# Python + Pillow (للأيقونة), curl, zip.
# المنافذ داخل الحزمة: 81 بوابة · 3000 خادم أكوان · 3003 خدمة الغرف · 3004 داخلي.
# ============================================================================
set -euo pipefail

PROJECT="${PROJECT:-$HOME/my-project}"
WORK="${WORK:-/tmp/akwan-packaging}"
BUILD="$WORK/src"            # نسخة بناء معزولة (node_modules روابط صلبة)
PAYLOAD="$WORK/payload/AKWAN"
NSISDIR="${NSISDIR:-$WORK/nsis/usr/share/nsis}"   # nsis مستخرج من deb بدون صلاحيات جذور
NODE_WIN_VER="${NODE_WIN_VER:-24.23.0}"
CADDY_VER="${CADDY_VER:-2.11.9}"

step() { printf '\n\033[1;33m== %s ==\033[0m\n' "$*"; }

step "0/7 الأيقونة"
python3 "$PROJECT/packaging/make-icon.py"

step "1/7 نسخة البناء المعزولة"
rm -rf "$BUILD"; mkdir -p "$BUILD"
rsync -a --exclude node_modules --exclude .next --exclude .next-prod --exclude .git \
      --exclude dev.log --exclude server.log --exclude deliverables \
      "$PROJECT/" "$BUILD/"
cp -al "$PROJECT/node_modules" "$BUILD/node_modules"     # روابط صلبة — لا مساحة إضافية
# توليد عميل Prisma يكتب داخل node_modules — انسخه فعلياً لتفادي تعديل الروابط الصلبة
rm -rf "$BUILD/node_modules/.prisma" "$BUILD/node_modules/@prisma/client"
cp -a "$PROJECT/node_modules/.prisma" "$BUILD/node_modules/.prisma"
mkdir -p "$BUILD/node_modules/@prisma" && cp -a "$PROJECT/node_modules/@prisma/client" "$BUILD/node_modules/@prisma/client"

step "2/7 ترقيع النسخة للبناء (محرك ويندوز + إيقاف تحسين الصور)"
python3 "$PROJECT/packaging/patch-build-copy.py" "$BUILD"

step "3/7 بناء نسخة الإنتاج المستقلة"
( cd "$BUILD" && DATABASE_URL="file:$BUILD/db/custom.db" NEXT_TELEMETRY_DISABLED=1 \
  NEXT_DIST_DIR=.next-prod NODE_OPTIONS=--max-old-space-size=2560 \
  node node_modules/next/dist/bin/next build --webpack )

step "4/7 تجميع الحزمة القابلة للتشغيل"
rm -rf "$WORK/payload"; mkdir -p "$PAYLOAD"
cp -a "$BUILD/.next-prod/standalone/."               "$PAYLOAD/app/"
mkdir -p "$PAYLOAD/app/.next" && cp -r "$BUILD/.next-prod/static" "$PAYLOAD/app/.next/static"
cp -r "$PROJECT/public" "$PAYLOAD/app/public"
mkdir -p "$PAYLOAD/realtime" "$PAYLOAD/gateway" "$PAYLOAD/runtime" "$PAYLOAD/bundle" "$PAYLOAD/brand"
cp -r "$PROJECT/mini-services/rooms-chat/index.ts" "$PROJECT/mini-services/rooms-chat/package.json" "$PAYLOAD/realtime/"
( cd "$PAYLOAD/realtime" && bun install --production )
cp "$PROJECT/packaging/gateway/Caddyfile" "$PAYLOAD/gateway/Caddyfile"
cp "$PROJECT/packaging/launcher.js" "$PAYLOAD/launcher.js"
cp "$PROJECT/packaging/stop-akwan.bat" "$PAYLOAD/stop-akwan.bat"
cp "$PROJECT/packaging/README-local.txt" "$PAYLOAD/README-local.txt"
cp "$PROJECT/packaging/icon/akwan.ico" "$PAYLOAD/brand/akwan.ico"
cp "$BUILD/db/custom.db" "$PAYLOAD/bundle/akwan.db"
unzip -q -o "$WORK/dl/node-v$NODE_WIN_VER-win-x64.zip" "node-v$NODE_WIN_VER-win-x64/node.exe" -d "$WORK/dl/nx"
mv "$WORK/dl/nx/node-v$NODE_WIN_VER-win-x64/node.exe" "$PAYLOAD/runtime/node.exe"
cp "$WORK/dl/gateway-win.exe" "$PAYLOAD/runtime/caddy.exe"

step "5/7 المثبّت NSIS"
mkdir -p "$WORK/nsis-build" && cp -r "$WORK/payload" "$WORK/nsis-build/payload"
cp -r "$PROJECT/packaging/icon" "$WORK/nsis-build/icon"
cp "$PROJECT/packaging/akwan-installer.nsi" "$WORK/nsis-build/akwan-installer.nsi"
( cd "$WORK/nsis-build" && NSISDIR="$NSISDIR" "$NSISDIR/../../bin/makensis" -V2 akwan-installer.nsi )
cp "$WORK/nsis-build/AKWAN-Setup.exe" "$PROJECT/deliverables/installer/AKWAN-Setup.exe"

step "6/7 الحزمة المحمولة + حزمة المصدر"
( cd "$WORK/payload" && zip -qr "$PROJECT/deliverables/installer/AKWAN-Portable.zip" AKWAN )
rm -rf "$WORK/source" && mkdir -p "$WORK/source"
rsync -a --exclude node_modules --exclude .next --exclude .next-prod --exclude .git \
      --exclude dev.log --exclude server.log --exclude deliverables \
      --exclude 'db/internal-token.key' "$PROJECT/" "$WORK/source/AKWAN/"
cp "$PROJECT/packaging/RUN-LOCALLY.md" "$WORK/source/README-RUN.md"
( cd "$WORK/source" && zip -qr "$PROJECT/deliverables/installer/AKWAN-Source.zip" AKWAN )

step "7/7 إخراج النتائج"
ls -lh "$PROJECT/deliverables/installer/"
echo "تم — ثلاثة ملفات جاهزة للتنزيل من /deliverables/"
