import type { Metadata, Viewport } from "next";

import { ServiceWorkerRegistration } from "@/components/service-worker-registration";

import "./globals.css";

export const metadata: Metadata = {
  title: "Preddit",
  description: "创业与 AI 话题信息源",
  applicationName: "Preddit",
  manifest: "/manifest.webmanifest",
  appleWebApp: {
    capable: true,
    // iOS 26 主屏 standalone 下 black-translucent 会触发系统 Liquid Glass 顶部模糊带；
    // default 让内容从状态栏下方开始，状态栏颜色由 theme-color(#0d0f12) 上色。
    statusBarStyle: "default",
    title: "Preddit",
  },
  other: {
    "apple-mobile-web-app-capable": "yes",
  },
  icons: {
    icon: "/icons/icon-192.png?v=6",
    apple: "/icons/apple-touch-icon.png?v=6",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0d0f12",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="zh-CN">
      <body>
        {children}
        <ServiceWorkerRegistration />
      </body>
    </html>
  );
}
