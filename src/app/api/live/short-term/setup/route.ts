import { decodeManualHalalParam } from "../../../../../lib/client-store.ts";
import { validateTicker } from "../../../../../server/config.ts";
import { loadShortTermSetup } from "../../../../../server/short-term-service.ts";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const symbol = params.get("symbol");
  if (!symbol) return Response.json({ error: "BAD_REQUEST", message: "ต้องระบุ symbol" }, { status: 400 });
  try {
    const ticker = validateTicker(symbol);
    const review = decodeManualHalalParam(ticker, params.get("review"));
    const data = await loadShortTermSetup(ticker, review);
    return Response.json(data, {
      headers: { "Cache-Control": review ? "private, no-store" : "public, s-maxage=30, stale-while-revalidate=60" },
    });
  } catch (error) {
    return Response.json(
      { error: error instanceof RangeError ? "BAD_SYMBOL" : "SETUP_ERROR", message: error instanceof RangeError ? "ชื่อหุ้นไม่ถูกต้อง" : "โหลดแผนเล่นสั้นไม่สำเร็จ" },
      { status: error instanceof RangeError ? 400 : 503 },
    );
  }
}
