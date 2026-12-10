import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Halal Stock Terminal",
    short_name: "Halal Stock",
    description: "วิเคราะห์หุ้นสหรัฐฯ แบบ Halal บนมือถือ: Stage 2 โซนรับ กราฟเทคนิค ข่าว และ Watchlist ส่วนตัว",
    start_url: "/",
    scope: "/",
    display: "standalone",
    orientation: "portrait-primary",
    background_color: "#070a0f",
    theme_color: "#070a0f",
    lang: "th",
    categories: ["finance", "utilities"],
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
