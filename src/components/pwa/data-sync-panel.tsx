"use client";
import { useState } from "react";
import { clientStore } from "../../lib/client-store";
import { useLocalData } from "../portfolio/use-portfolio";

/** Export/Import JSON for Watchlist, manual Halal reviews, and planner settings (also imports desktop backup files). */
export function DataSyncPanel() {
  const data = useLocalData();
  const [message, setMessage] = useState<{ ok: boolean; text: string } | null>(null);

  const exportFile = () => {
    const blob = new Blob([clientStore.exportJson()], { type: "application/json;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `halal-stock-pwa-${new Date().toISOString().slice(0, 10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    setMessage({ ok: true, text: "ดาวน์โหลดไฟล์สำรองแล้ว" });
  };

  const importFile = async (file: File | undefined) => {
    if (!file) return;
    setMessage(null);
    try {
      const next = clientStore.importJson(await file.text());
      setMessage({
        ok: true,
        text: `นำเข้าเรียบร้อย: Watchlist ${next.watchlist.length} ตัว · ผลตรวจ Halal ${next.halalReviews.length} ตัว`,
      });
    } catch (e) {
      setMessage({ ok: false, text: e instanceof Error ? e.message : "นำเข้าไม่สำเร็จ" });
    }
  };

  return (
    <div className="space-y-3 text-xs leading-5 text-slate-300">
      <p>
        ข้อมูลในอุปกรณ์นี้: <strong>Watchlist {data.watchlist.length} ตัว</strong> ·{" "}
        <strong>ผลตรวจ Halal {data.halalReviews.length} ตัว</strong> ·{" "}
        <strong>เช็กลิสต์ {data.checklists.length} รายการ</strong>
      </p>
      <p className="text-slate-400">
        เก็บอยู่ในเบราว์เซอร์เครื่องนี้เท่านั้น ไม่มีฐานข้อมูลกลาง — กดส่งออกไฟล์เพื่อย้ายไปเครื่องอื่น หรือนำเข้าไฟล์สำรองจากเวอร์ชันคอม (ดึงเฉพาะ Watchlist และผลตรวจ Halal) ได้เลย
      </p>
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={exportFile} className="rounded-lg bg-sky-500/80 px-3 py-2 font-bold text-white hover:bg-sky-500">
          ส่งออกข้อมูล (JSON)
        </button>
        <label className="cursor-pointer rounded-lg border border-white/15 px-3 py-2 text-slate-200 hover:bg-white/10">
          นำเข้าจากไฟล์
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={(e) => { void importFile(e.target.files?.[0]); e.target.value = ""; }}
          />
        </label>
      </div>
      {message ? <p className={message.ok ? "text-emerald-300" : "text-amber-300"}>{message.text}</p> : null}
    </div>
  );
}
