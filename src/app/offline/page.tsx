"use client";

export default function OfflinePage() {
  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col items-center justify-center px-6 text-center">
      <div className="rounded-2xl border border-white/10 bg-[#10141d] p-6">
        <p className="text-xs font-semibold uppercase tracking-wider text-amber-300">Offline</p>
        <h1 className="mt-2 text-xl font-bold text-white">ไม่มีการเชื่อมต่ออินเทอร์เน็ต</h1>
        <p className="mt-2 text-sm leading-6 text-slate-300">
          Halal Stock Terminal ไม่แสดงราคาหุ้นค้างจากแคชเก่าเพื่อป้องกันการดูราคาผิดพลาด กรุณาต่อเน็ตแล้วโหลดใหม่อีกครั้ง
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-5 w-full rounded-xl bg-emerald-400 px-4 py-2.5 text-sm font-bold text-slate-950 hover:bg-emerald-300"
        >
          ลองเชื่อมต่อใหม่
        </button>
      </div>
    </main>
  );
}
