import { loadMacro } from "../../../../server/macro-service.ts";

export const runtime = "nodejs";

export async function GET() {
  try { return Response.json(await loadMacro()); }
  catch { return Response.json({ error: "MACRO_ERROR", message: "ดึงตัวเลขเศรษฐกิจไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 }); }
}
