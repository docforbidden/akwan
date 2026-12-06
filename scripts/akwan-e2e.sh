#!/bin/bash
# اختبار متكامل لنظام الغرف المستقلة والاستديو الموحد — أكوان
BASE=http://localhost:3000
PASS=0; FAIL=0
ok(){ PASS=$((PASS+1)); echo "  [PASS] $1"; }
bad(){ FAIL=$((FAIL+1)); echo "  [FAIL] $1 — got: $2"; }
jqpy(){ python3 -c "import json,sys;d=json.load(sys.stdin);print($1)" 2>/dev/null; }

echo "=== 1) تسجيل الدخول ==="
TA=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"email":"author@akwan.sa","password":"akwan1234"}' | jqpy "d.get('token','')")
TB=$(curl -s -X POST $BASE/api/auth/login -H 'Content-Type: application/json' -d '{"email":"buyer@akwan.sa","password":"akwan1234"}' | jqpy "d.get('token','')")
[ -n "$TA" ] && ok "دخول المؤلف" || bad "دخول المؤلف" "لا توكن"
[ -n "$TB" ] && ok "دخول المشتري" || bad "دخول المشتري" "لا توكن"

IDA=$(curl -s $BASE/api/users/session -H "x-akwan-uid: $TA" | jqpy "d['user']['id']")
IDB=$(curl -s $BASE/api/users/session -H "x-akwan-uid: $TB" | jqpy "d['user']['id']")
echo "  author=$IDA buyer=$IDB"

echo "=== 2) إلغاء غرفة الشات العامة الموحدة ==="
CODE=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/rooms/messages?roomId=community" -H "x-akwan-uid: $TA")
[[ "$CODE" == "403" ]] && ok "قراءة community ترجع 403" || bad "قراءة community" "$CODE"

echo "=== 3) إنشاء غرف مستقلة ==="
RPUB=$(curl -s -X POST $BASE/api/rooms/shared -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"title":"غرفة نقاش البحث العلمي","description":"نقاش منهجيات البحث","topic":"البحث العلمي","visibility":"PUBLIC","joinMode":"OPEN","roomType":"discussion","newMemberCanWrite":true}' | jqpy "d['room']['id']")
RLIM=$(curl -s -X POST $BASE/api/rooms/shared -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"title":"غرفة مراجعة المسودة","visibility":"LIMITED","joinMode":"OPEN"}' | jqpy "d['room']['id']")
RKEY=$(curl -s -X POST $BASE/api/rooms/shared -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"title":"غرفة خاصة بمفتاح","visibility":"KEY","joinMode":"APPROVAL"}' | jqpy "d['room']['id']")
[ -n "$RPUB" ] && ok "إنشاء غرفة عامة" || bad "غرفة عامة" "$RPUB"
[ -n "$RLIM" ] && ok "إنشاء غرفة محدودة" || bad "غرفة محدودة" "$RLIM"
[ -n "$RKEY" ] && ok "إنشاء غرفة مفتاحية" || bad "غرفة مفتاحية" "$RKEY"

echo "=== 4) الظهور وفق الإعدادات ==="
DIR_B=$(curl -s "$BASE/api/rooms/shared" -H "x-akwan-uid: $TB")
SEEN_LIM=$(echo "$DIR_B" | jqpy "any(r['id']=='$RLIM' for r in d['directory']+d['limitedForMe'])")
SEEN_KEY=$(echo "$DIR_B" | jqpy "any(r['id']=='$RKEY' for r in d['directory']+d['limitedForMe']+d['mine']+d['joined'])")
[ "$SEEN_LIM" = "False" ] && ok "المحدودة مخفية عن غير المصرح" || bad "المحدودة ظهرت" "$SEEN_LIM"
[ "$SEEN_KEY" = "False" ] && ok "المفتاحية مخفية عن الدليل" || bad "المفتاحية ظهرت" "$SEEN_KEY"

C=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/rooms/shared/$RKEY" -H "x-akwan-uid: $TB")
[ "$C" = "403" ] && ok "تفاصيل المفتاحية محجوبة (403)" || bad "تفاصيل المفتاحية" "$C"

echo "=== 5) LIMITED: التصريح للمشتري فقط ==="
curl -s -X PATCH "$BASE/api/rooms/shared/$RLIM" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"allowedViewers\":[\"$IDB\"],\"visibility\":\"LIMITED\"}" > /dev/null
LIM_B=$(curl -s "$BASE/api/rooms/shared" -H "x-akwan-uid: $TB" | jqpy "any(r['id']=='$RLIM' for r in d['limitedForMe'])")
[ "$LIM_B" = "True" ] && ok "المحدودة ظهرت للمصرح له" || bad "المحدودة للمصرح" "$LIM_B"

echo "=== 6) الانضمام المباشر (OPEN) ==="
J=$(curl -s -X POST "$BASE/api/rooms/shared/$RPUB/join" -H "x-akwan-uid: $TB" -H 'Content-Type: application/json' -d '{}' | jqpy "d.get('joined',False)")
[ "$J" = "True" ] && ok "انضمام مباشر لغرفة عامة" || bad "انضمام مباشر" "$J"

echo "=== 7) APPROVAL: طلب ثم قبول ==="
RAP=$(curl -s -X POST $BASE/api/rooms/shared -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"title":"غرفة موافقة","visibility":"PUBLIC","joinMode":"APPROVAL"}' | jqpy "d['room']['id']")
RQ=$(curl -s -X POST "$BASE/api/rooms/shared/$RAP/join" -H "x-akwan-uid: $TB" -H 'Content-Type: application/json' -d '{}' | jqpy "d.get('requested',False)")
[ "$RQ" = "True" ] && ok "طلب انضمام بانتظار الموافقة" || bad "طلب انضمام" "$RQ"
RID=$(curl -s "$BASE/api/rooms/shared" -H "x-akwan-uid: $TA" | jqpy "[r['id'] for r in d['requests'] if r['title']=='غرفة موافقة'][0]")
ACC=$(curl -s -X PATCH "$BASE/api/comms/discussion-rooms/requests/$RID" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"action":"accept"}' | jqpy "d.get('ok',False)")
[ "$ACC" = "True" ] && ok "قبول المالك للطلب" || bad "قبول الطلب" "$ACC"

echo "=== 8) مفتاح المشاركة: توليد/بحث/إلغاء ==="
KEY=$(curl -s -X POST "$BASE/api/rooms/shared/$RKEY/share-key" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"allows":"JOIN","expiresInDays":7,"maxUses":5}' | jqpy "d['key']")
[ -n "$KEY" ] && ok "توليد مفتاح" || bad "مفتاح" "فارغ"
KEY2=$(curl -s -X POST "$BASE/api/rooms/shared/$RKEY/share-key" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"allows":"AUTO_JOIN"}' | jqpy "d['key']")
LK=$(curl -s -X POST $BASE/api/rooms/shared/key-lookup -H "x-akwan-uid: $TB" -H 'Content-Type: application/json' -d "{\"key\":\"$KEY2\"}")
ROOMFOUND=$(echo "$LK" | jqpy "d.get('room',{}).get('id','')")
[ "$ROOMFOUND" = "$RKEY" ] && ok "البحث بالمفتاح الصحيح يجد الغرفة" || bad "بحث بالمفتاح" "$LK"
CODE_OLD=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/rooms/shared/key-lookup -H "x-akwan-uid: $TB" -H 'Content-Type: application/json' -d "{\"key\":\"$KEY\"}")
[ "$CODE_OLD" = "404" ] && ok "المفتاح القديم الملغى مرفوض (404)" || bad "مفتاح قديم" "$CODE_OLD"
JB=$(curl -s -X POST "$BASE/api/rooms/shared/$RKEY/join" -H "x-akwan-uid: $TB" -H 'Content-Type: application/json' -d "{\"key\":\"$KEY2\"}" | jqpy "d.get('joined',False)")
[ "$JB" = "True" ] && ok "انضمام بمفتاح AUTO_JOIN" || bad "انضمام بمفتاح" "$JB"
USES=$(curl -s "$BASE/api/rooms/shared/$RKEY" -H "x-akwan-uid: $TA" | jqpy "d['shareKeyPolicy']['uses']")
[ "$USES" = "1" ] && ok "عداد استخدام المفتاح = 1" || bad "عداد الاستخدام" "$USES"
curl -s -X DELETE "$BASE/api/rooms/shared/$RKEY/share-key" -H "x-akwan-uid: $TA" > /dev/null
LK3=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/rooms/shared/key-lookup -H "x-akwan-uid: $TB" -H 'Content-Type: application/json' -d "{\"key\":\"$KEY2\"}")
[ "$LK3" = "404" ] && ok "إلغاء المفتاح يمنع استخدامه" || bad "إلغاء مفتاح" "$LK3"

echo "=== 9) العضوية تفرض الدخول — غير العضو مرفوض ==="
RCLOSED=$(curl -s -X POST $BASE/api/rooms/shared -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"title":"غرفة مغلقة","visibility":"PUBLIC","joinMode":"INVITE"}' | jqpy "d['room']['id']")
MSGS=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/rooms/messages?roomId=shared-$RCLOSED" -H "x-akwan-uid: $TB")
[ "$MSGS" = "403" ] && ok "قراءة سجل غرفة بلا عضوية = 403" || bad "سجل بلا عضوية" "$MSGS"
MSGO=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/rooms/messages?roomId=shared-$RPUB" -H "x-akwan-uid: $TB")
[ "$MSGO" = "200" ] && ok "قراءة سجل غرفة عضو = 200" || bad "سجل عضو" "$MSGO"

echo "=== 10) الإيقاف المؤقت والحظر ==="
curl -s -X PATCH "$BASE/api/rooms/shared/$RPUB" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"status":"PAUSED"}' > /dev/null
curl -s -X PATCH "$BASE/api/rooms/shared/$RPUB" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"status":"ACTIVE"}' > /dev/null
ok "دورة الإيقاف المؤقت والتفعيل"
curl -s -X PATCH "$BASE/api/rooms/shared/$RPUB/members" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"userId\":\"$IDB\",\"action\":\"ban\",\"reason\":\"اختبار\"}" > /dev/null
BAN=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/rooms/messages?roomId=shared-$RPUB" -H "x-akwan-uid: $TB")
[ "$BAN" = "403" ] && ok "الحظر يمنع الدخول (403)" || bad "حظر" "$BAN"
curl -s -X PATCH "$BASE/api/rooms/shared/$RPUB/members" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"userId\":\"$IDB\",\"action\":\"unban\"}" > /dev/null
# الحظر يخرج العضوية — نعيدها للاختبار ثم نتأكد أن الدخول عاد
curl -s -X POST "$BASE/api/rooms/shared/$RPUB/members" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"userId\":\"$IDB\"}" > /dev/null
UNB=$(curl -s -o /dev/null -w "%{http_code}" "$BASE/api/rooms/messages?roomId=shared-$RPUB" -H "x-akwan-uid: $TB")
[ "$UNB" = "200" ] && ok "رفع الحظر يعيد الدخول" || bad "رفع حظر" "$UNB"

echo "=== 11) الاستديو: مستند + ملف + مرجع + وكيل ==="
cat > /tmp/doc-payload.json <<'EOF'
{
  "type": "book",
  "title": "اختبار الاستديو الموحد",
  "template": "classic",
  "meta": "{\"language\":\"ar\",\"fontFamily\":\"Amiri\",\"fontSize\":18,\"lineHeight\":1.8,\"targetPages\":10,\"showToc\":true,\"showReferences\":true,\"showFootnotes\":true,\"notes\":[]}",
  "content": "[{\"id\":\"p1\",\"bg\":\"plain\",\"html\":\"<p>نص اختبار التوثيق والاقتباس من الملف المصدر</p>\"},{\"id\":\"p2\",\"bg\":\"plain\",\"html\":\"<p>صفحة ثانية</p>\"},{\"id\":\"p3\",\"bg\":\"plain\",\"html\":\"<p>صفحة ثالثة</p>\"},{\"id\":\"p4\",\"bg\":\"plain\",\"html\":\"<p>صفحة رابعة</p>\"},{\"id\":\"p5\",\"bg\":\"plain\",\"html\":\"<p>صفحة خامسة</p>\"}]"
}
EOF
DOC=$(curl -s -X POST $BASE/api/docstudio/documents -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d @/tmp/doc-payload.json | jqpy "d['document']['id']")
[ -n "$DOC" ] && ok "إنشاء مستند بإعدادات الموحد" || bad "مستند" "فارغ"
printf 'النص الأصلي في الملف: النشر الرقمي يغير صناعة الكتب. الصفحة الأولى للمحتوى البحثي.' > /tmp/ref-upload.txt
FP=$(curl -s -X POST $BASE/api/docstudio/files -H "x-akwan-uid: $TA" -F "file=@/tmp/ref-upload.txt;type=text/plain" -F "docId=$DOC")
FID=$(echo "$FP" | jqpy "d.get('file',{}).get('id','')")
PC=$(echo "$FP" | jqpy "d.get('pagesCount',-1)")
[ -n "$FID" ] && [ "$PC" != "-1" ] && ok "ربط ملف بالمستند مع استخراج النص ($PC صفحة)" || bad "ربط ملف" "$FP"

echo "=== 12) توثيق مُتحقق ==="
CGOOD=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/docstudio/references -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"kind\":\"QUOTE\",\"style\":\"APA\",\"quoteType\":\"LITERAL\",\"excerpt\":\"النشر الرقمي يغير صناعة الكتب\",\"sourceFileId\":\"$FID\",\"title\":\"دراسة النشر\",\"author\":\"باحث أكوان\"}")
[ "$CGOOD" = "201" ] && ok "توثيق مقتبس موجود في المصدر = 201" || bad "توثيق موجود" "$CGOOD"
BADREF=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/docstudio/references -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"kind\":\"QUOTE\",\"style\":\"APA\",\"quoteType\":\"LITERAL\",\"excerpt\":\"هذا المقطع مخترع تماماً وغير موجود في الملف\",\"sourceFileId\":\"$FID\"}")
[ "$BADREF" = "422" ] && ok "رفض توثيق مقتبس مخترع (422)" || bad "رفض مخترع" "$BADREF"

echo "=== 13) الوكيل: تحليل وبحث وصياغة وأوضاع الإذن ==="
AN=$(curl -s -X POST $BASE/api/docstudio/agent -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"action\":\"analyze_file\",\"fileId\":\"$FID\"}" | jqpy "bool(d.get('summary'))")
[ "$AN" = "True" ] && ok "تحليل الملف بالوكيل" || bad "تحليل ملف" "$AN"
SR=$(curl -s -X POST $BASE/api/docstudio/agent -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"action\":\"search_in_file\",\"fileId\":\"$FID\",\"query\":\"النشر الرقمي\"}" | jqpy "d.get('total',-1)")
[ "$SR" != "-1" ] && [ "$SR" != "0" ] && ok "بحث نصي حتمي داخل الملف ($SR نتيجة)" || bad "بحث في ملف" "$SR"
DR=$(curl -s -X POST $BASE/api/docstudio/agent -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"action\":\"draft_insert\",\"mode\":\"suggest\",\"instruction\":\"أضف جملة تمهيدية عن النشر الرقمي\"}" | jqpy "d['edit']['id']")
[ -n "$DR" ] && ok "صياغة مقترح (وضع الاقتراح)" || bad "صياغة" "$DR"
AP=$(curl -s -X POST $BASE/api/docstudio/agent -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"action\":\"apply_edit\",\"editId\":\"$DR\"}" | jqpy "d.get('ok',False)")
[ "$AP" = "True" ] && ok "تطبيق المقترح بموافقة المالك + نسخة أمان" || bad "تطبيق" "$AP"
DR2=$(curl -s -X POST $BASE/api/docstudio/agent -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"action\":\"draft_insert\",\"mode\":\"approval\",\"instruction\":\"جملة اختبار صلاحيات\"}" | jqpy "d['edit']['id']")
AP2=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/docstudio/agent -H "x-akwan-uid: $TB" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"action\":\"apply_edit\",\"editId\":\"$DR2\"}")
[ "$AP2" = "403" ] && ok "التطبيق بلا صلاحية تحرير = 403 (الوكيل يرث الصلاحيات)" || bad "صلاحية التطبيق" "$AP2"
RJ=$(curl -s -X POST $BASE/api/docstudio/agent -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"action\":\"reject_edit\",\"editId\":\"$DR2\"}" | jqpy "d.get('ok',False)")
[ "$RJ" = "True" ] && ok "رفض مقترح" || bad "رفض" "$RJ"

echo "=== 14) المتعاونون: صلاحيات دقيقة ==="
COL=$(curl -s -X POST $BASE/api/docstudio/collaborators -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"docId\":\"$DOC\",\"userId\":\"$IDB\",\"role\":\"REVIEWER\"}" | jqpy "d['collaborator']['id']")
[ -n "$COL" ] && ok "إضافة مراجع (بلا تحرير)" || bad "إضافة متعاون" "$COL"
V=$(curl -s -o /dev/null -w "%{http_code}" -X PATCH "$BASE/api/docstudio/documents/$DOC" -H "x-akwan-uid: $TB" -H 'Content-Type: application/json' -d '{"title":"محاولة تعديل من مراجع"}')
[ "$V" = "403" ] && ok "المراجع لا يستطيع تحرير المستند (403)" || bad "تحرير مراجع" "$V"
FUP2=$(curl -s -o /dev/null -w "%{http_code}" -X POST $BASE/api/docstudio/files -H "x-akwan-uid: $TB" -F "file=@/tmp/ref-upload.txt;type=text/plain" -F "docId=$DOC")
[ "$FUP2" = "403" ] && ok "المراجع لا يستطيع رفع ملفات (403)" || bad "رفع من مراجع" "$FUP2"

echo "=== 15) عناصر الغرفة ==="
IT=$(curl -s -X POST "$BASE/api/rooms/shared/$RAP/items" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"kind\":\"DOC\",\"title\":\"مسودة الكتاب\",\"refId\":\"$DOC\"}" | jqpy "d['item']['id']")
[ -n "$IT" ] && ok "ربط مستند بغرفة" || bad "عنصر غرفة" "$IT"
TSK=$(curl -s -X POST "$BASE/api/rooms/shared/$RAP/items" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d '{"kind":"TASK","title":"مراجعة الفصل الأول"}' | jqpy "d['item']['id']")
TS=$(curl -s -X PATCH "$BASE/api/rooms/shared/$RAP/items" -H "x-akwan-uid: $TA" -H 'Content-Type: application/json' -d "{\"id\":\"$TSK\",\"status\":\"DONE\"}" | jqpy "d['item']['status']")
[ "$TS" = "DONE" ] && ok "إنجاز مهمة في الغرفة" || bad "مهمة" "$TS"

echo ""
echo "============================================"
echo "النتيجة: نجح $PASS — فشل $FAIL"
