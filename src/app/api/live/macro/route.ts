import { loadMacro } from "../../../../server/macro-service.ts";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const force = new URL(request.url).searchParams.get("refresh") === "1";
  try {
    return Response.json(await loadMacro(force), {
      headers: { "Cache-Control": force ? "no-store" : "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch {
    return Response.json({ error: "MACRO_ERROR", message: "ดึงตัวเลขเศรษฐกิจไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
