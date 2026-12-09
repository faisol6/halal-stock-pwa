import { decodeManualHalalParam } from "../../../../lib/client-store.ts";
import { validateTicker } from "../../../../server/config.ts";
import { loadPriceZones } from "../../../../server/price-zones-service.ts";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const mode = params.get("mode") ?? "swing";
  const symbol = params.get("symbol");
  if (!symbol || !["day", "swing"].includes(mode)) {
    return Response.json({ error: "Invalid symbol or mode" }, { status: 400 });
  }
  try {
    const ticker = validateTicker(symbol);
    const review = decodeManualHalalParam(ticker, params.get("review"));
    const data = await loadPriceZones(ticker, mode as "day" | "swing", review);
    const cacheHeader = review ? "private, no-store" : "public, s-maxage=45, stale-while-revalidate=60";
    return Response.json(data, { headers: { "Cache-Control": cacheHeader } });
  } catch (error) {
    return Response.json(
      { error: error instanceof RangeError ? "Invalid ticker" : "โหลดโซนราคาไม่สำเร็จ กรุณาลองใหม่" },
      { status: error instanceof RangeError ? 400 : 503 },
    );
  }
}
