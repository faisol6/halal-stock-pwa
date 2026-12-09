import { loadCalendar } from "../../../../server/calendar-service.ts";
import { parseTickerListParam } from "../../../../server/config.ts";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const tickers = parseTickerListParam(new URL(request.url).searchParams.get("tickers"), 40);
  try {
    return Response.json(await loadCalendar(tickers), {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch {
    return Response.json({ error: "CALENDAR_ERROR", message: "รวมปฏิทินไม่สำเร็จ กรุณาลองใหม่" }, { status: 503 });
  }
}
