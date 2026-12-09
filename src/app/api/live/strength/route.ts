import { parseTickerListParam } from "../../../../server/config.ts";
import { loadStrength, loadStrengthRanking } from "../../../../server/strength-service.ts";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  try {
    if (params.get("view") === "ranking") {
      const tickers = parseTickerListParam(params.get("tickers"), 40);
      return Response.json(await loadStrengthRanking(tickers), {
        headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
      });
    }
    const symbol = params.get("symbol");
    if (!symbol) return Response.json({ error: "BAD_SYMBOL", message: "ต้องระบุ symbol" }, { status: 400 });
    return Response.json(await loadStrength(symbol), {
      headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=600" },
    });
  } catch (error) {
    const bad = error instanceof Error && /ticker/i.test(error.message);
    return Response.json(
      { error: bad ? "BAD_SYMBOL" : "STRENGTH_ERROR", message: bad ? "ชื่อหุ้นไม่ถูกต้อง" : "เทียบความแข็งแกร่งไม่สำเร็จ ลองใหม่อีกครั้ง" },
      { status: bad ? 400 : 503 },
    );
  }
}
