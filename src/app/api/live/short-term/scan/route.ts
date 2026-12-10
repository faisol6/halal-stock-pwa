import { parseTickerListParam } from "../../../../../server/config.ts";
import { evaluateShortTermBatch, loadShortTermUniverse } from "../../../../../server/short-term-service.ts";
import type { HalalReview } from "../../../../../types/portfolio.ts";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function GET(request: Request) {
  const priority = parseTickerListParam(new URL(request.url).searchParams.get("tickers"), 100);
  try {
    const universe = await loadShortTermUniverse(priority);
    return Response.json(
      { universe, generatedAt: new Date().toISOString() },
      { headers: { "Cache-Control": priority.length ? "private, no-store" : "public, s-maxage=3600, stale-while-revalidate=7200" } },
    );
  } catch {
    return Response.json({ error: "SCAN_UNIVERSE_ERROR", message: "โหลดรายชื่อหุ้นไม่สำเร็จ" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { tickers?: unknown; reviews?: unknown };
    const raw = Array.isArray(body.tickers) ? body.tickers.filter((t): t is string => typeof t === "string").join(",") : "";
    const tickers = parseTickerListParam(raw, 8);
    if (!tickers.length) {
      return Response.json({ error: "BAD_REQUEST", message: "ต้องส่งรายชื่อหุ้น 1–8 ตัว" }, { status: 400 });
    }
    const reviews: Record<string, HalalReview | undefined> = {};
    if (Array.isArray(body.reviews)) {
      for (const item of body.reviews) {
        if (item && typeof item === "object" && typeof (item as HalalReview).ticker === "string") {
          const rev = item as HalalReview;
          if (rev.verdict === "PASS" || rev.verdict === "FAIL") reviews[rev.ticker.toUpperCase()] = rev;
        }
      }
    }
    const rows = await evaluateShortTermBatch(tickers, reviews);
    return Response.json({ rows, evaluatedAt: new Date().toISOString() }, { headers: { "Cache-Control": "private, no-store" } });
  } catch {
    return Response.json({ error: "SHORT_SCAN_ERROR", message: "สแกนเล่นสั้นไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
