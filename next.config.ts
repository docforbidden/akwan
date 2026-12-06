import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  /* مجلد البناء قابل للتوجيه عبر البيئة — يتيح اختبار بناء الإنتاج في مجلد معزول
     (.next-prod) دون المساس بمجلد .next الذي يعمل عليه خادم التطوير الحي */
  distDir: process.env.NEXT_DIST_DIR || ".next",
  /* تعطيل قناة تصحيح React التجريبية (مفعّلة افتراضياً في next 16.4.6):
     تعتمد على معرّف طلب وقناة WebSocket أثناء التطوير، ولو فشلت تقضي على
     تقييم وحدة الإقلاع صامتاً فلا تكتمل الإمابة وتبقى شاشة الإقلاع للأبد */
  experimental: { reactDebugChannel: false },
  /* config options here */
  typescript: {
    ignoreBuildErrors: true,
  },
  reactStrictMode: false,
};

export default nextConfig;

// refresh: reloaded for regenerated prisma client (certificate templates schema)
