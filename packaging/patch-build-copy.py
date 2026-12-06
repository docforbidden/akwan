#!/usr/bin/env python3
"""patch-build-copy.py — ترقيع نسخة البناء المعزولة قبل بناء الإنتاج.
1) إضافة هدف محرك Prisma لويندوز (binaryTargets) حتى تعمل قاعدة البيانات داخل الحزمة المثبّتة.
2) تعطيل تحسين الصور (unoptimized) حتى لا يعتمد التشغيل على ثنائيات sharp الخاصة بلينكس.
3) خيارات webpack لتقليل استهلاك الذاكرة أثناء البناء."""
import sys

build = sys.argv[1] if len(sys.argv) > 1 else '.'

# 1) مخطط Prisma — محرك استعلام لويندوز
p = f'{build}/prisma/schema.prisma'
s = open(p, encoding='utf-8').read()
old = 'generator client {\n  provider = "prisma-client-js"\n}'
if old in s and 'binaryTargets' not in s:
    s = s.replace(old, old.replace(
        '"prisma-client-js"\n',
        '"prisma-client-js"\n  binaryTargets = ["native", "windows"] // محرك الاستعلام لويندوز داخل الحزمة المثبّتة\n'), 1)
    open(p, 'w', encoding='utf-8').write(s)
    print('schema patched (binaryTargets +windows)')

# 2) إعدادات Next — unoptimized images + webpack memory optimizations
p2 = f'{build}/next.config.ts'
s2 = open(p2, encoding='utf-8').read()
if 'unoptimized' not in s2:
    old2 = '  reactStrictMode: false,'
    new2 = ('  reactStrictMode: false,\n'
            '  /* الحزمة المحلية: تحسين الصور معطل — لا يعتمد التشغيل على ثنائيات sharp الخاصة بلينكس */\n'
            '  images: { unoptimized: true },')
    s2 = s2.replace(old2, new2, 1)
if 'webpackMemoryOptimizations' not in s2:
    old3 = '  experimental: { reactDebugChannel: false },'
    if old3 in s2:
        s2 = s2.replace(old3,
            '  experimental: { reactDebugChannel: false, cpus: 1, webpackMemoryOptimizations: true },', 1)
    else:
        old3b = '  experimental: { reactDebugChannel: false, cpus: 1, webpackMemoryOptimizations: true },'
        if old3b not in s2:  # أضف الخيارين إذا كان السطر مختلفاً
            s2 = s2.replace('  reactStrictMode: false,', '  reactStrictMode: false,\n  experimental: { cpus: 1, webpackMemoryOptimizations: true },', 1)
open(p2, 'w', encoding='utf-8').write(s2)
print('next.config patched (images.unoptimized + webpackMemoryOptimizations)')
