import { loadFed } from "../../../../server/fed-service.ts";

export const runtime = "nodejs";

export async function GET() {
  try { return Response.json(await loadFed()); }
  catch { return Response.json({ error: "FED_ERROR", message: "ดึงข้อมูล Fed ไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 }); }
}
