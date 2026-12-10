import { loadMarketPulse } from "../../../../../server/short-term-service.ts";

export const runtime = "nodejs";

export async function GET() {
  try {
    const data = await loadMarketPulse();
    return Response.json(data, {
      headers: { "Cache-Control": "public, s-maxage=30, stale-while-revalidate=60" },
    });
  } catch {
    return Response.json({ error: "PULSE_ERROR", message: "โหลดข้อมูลตลาดและกลุ่มอุตสาหกรรมไม่สำเร็จ" }, { status: 503 });
  }
}
