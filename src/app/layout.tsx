import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import "./globals.css";

export const metadata: Metadata = {
  title: "Halal Stock Terminal",
  description: "วิเคราะห์หุ้นสหรัฐฯ แบบ Halal บนมือถือ: Stage 2 โซนรับ กราฟเทคนิค ข่าว และ Watchlist ส่วนตัว",
  applicationName: "Halal Stock Terminal",
  appleWebApp: {
    capable: true,
    title: "Halal Stock",
    statusBarStyle: "black-translucent",
  },
  formatDetection: {
    telephone: false,
  },
};

export const viewport: Viewport = {
  themeColor: "#090b10",
  width: "device-width",
  initialScale: 1,
  maximumScale: 5,
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="th">
      <body>{children}</body>
    </html>
  );
}
