#!/usr/bin/env python3
"""make-icon.py — توليد أيقونة ويندوز متعددة الأحجام من شعار أكوان الرسمي.
المصدر: public/brand/akwan-emblem.png → packaging/icon/akwan.ico (16→256px)."""
from PIL import Image
import os, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src_path = os.path.join(ROOT, 'public', 'brand', 'akwan-emblem.png')
out_path = os.path.join(ROOT, 'packaging', 'icon', 'akwan.ico')

src = Image.open(src_path).convert('RGBA')
trimmed = src.crop(src.getbbox())  # إزالة الحواف الشفافة لتعظيم مساحة الأيقونة
sizes = [16, 24, 32, 48, 64, 96, 128, 256]
imgs = []
for s in sizes:
    im = trimmed.copy()
    im.thumbnail((s, s), Image.LANCZOS)
    canvas = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    canvas.paste(im, ((s - im.width) // 2, (s - im.height) // 2), im)
    imgs.append(canvas)
os.makedirs(os.path.dirname(out_path), exist_ok=True)
imgs[-1].save(out_path, format='ICO', sizes=[(s, s) for s in sizes], append_images=imgs[:-1])
print(f'icon saved: {out_path} ({os.path.getsize(out_path)} bytes)')
