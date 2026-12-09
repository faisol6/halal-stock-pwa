import { checkAlerts } from "../../../../server/alerts-service.ts";
import { parseTickerListParam } from "../../../../server/config.ts";
import type { HalalReview } from "../../../../types/portfolio.ts";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const tickers = parseTickerListParam(new URL(request.url).searchParams.get("tickers"), 40);
  try {
    return Response.json(await checkAlerts(tickers), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json({ error: "ALERTS_ERROR", message: "ตรวจการแจ้งเตือนไม่สำเร็จ" }, { status: 503 });
  }
}

export async function POST(request: Request) {
  try {
    const body = (await request.json()) as { tickers?: unknown; reviews?: unknown };
    const rawTickers = Array.isArray(body?.tickers) ? body.tickers.filter((t): t is string => typeof t === "string").join(",") : "";
    const tickers = parseTickerListParam(rawTickers, 40);
    const reviews: Record<string, HalalReview | undefined> = {};
    if (Array.isArray(body?.reviews)) {
      for (const item of body.reviews) {
        if (item && typeof item === "object" && typeof (item as HalalReview).ticker === "string") {
          const rev = item as HalalReview;
          if (rev.verdict === "PASS" || rev.verdict === "FAIL") reviews[rev.ticker.toUpperCase()] = rev;
        }
      }
    }
    return Response.json(await checkAlerts(tickers, reviews), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch {
    return Response.json({ error: "ALERTS_ERROR", message: "ตรวจการแจ้งเตือนไม่สำเร็จ" }, { status: 503 });
  }
}
