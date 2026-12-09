import type { DataStatus } from "../../types/data-source";

const MESSAGE: Partial<Record<DataStatus, string>> = {
  STALE_CACHE: "บางแผงใช้ข้อมูลเก่า — ตัวเลขอาจไม่ตรงกับตลาดตอนนี้ ลองกดอัปเดต",
  MOCK_FALLBACK: "บางแผงแสดงข้อมูลตัวอย่างเพราะดึงของจริงไม่ได้ — ห้ามใช้ตัดสินใจ",
  CONFIGURATION_REQUIRED: "ต้องตั้งค่า SEC_USER_AGENT ใน Vercel Environment Variables (หรือ .env.local)",
  UNAVAILABLE: "ดึงข้อมูลบางส่วนไม่ได้ — ลองกดอัปเดตอีกครั้ง",
};

/** Shown only when something needs attention; healthy data is a small dot in the header. */
export function DataHealthBanner({ status, onRefresh, refreshing }: { status: DataStatus; onRefresh: () => void; refreshing: boolean }) {
  const message = MESSAGE[status];
  if (!message) return null;
  return <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/25 bg-amber-400/8 px-4 py-2.5 text-xs text-amber-100">
    <span>{message}</span>
    <button type="button" onClick={onRefresh} className="rounded-lg border border-amber-300/30 px-3 py-1 font-bold hover:bg-white/5">{refreshing ? "กำลังอัปเดต…" : "อัปเดตข้อมูล"}</button>
  </div>;
}
