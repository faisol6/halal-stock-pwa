import { validateTicker } from "../../../../../../server/config.ts";
import { evaluateEventWatchBatch } from "../../../../../../server/event-watch/event-watch-runtime.ts";
import type { UniverseExchange, UniverseSecurity } from "../../../../../../types/universe.ts";

export const runtime = "nodejs";
export const maxDuration = 60;

const EXCHANGES = new Set<UniverseExchange>(["NASDAQ", "NYSE", "NYSEAMERICAN", "OTC", "OTHER"]);

/** Evaluates a small batch (up to 5 companies) statelessly and returns compact cards for browser storage. */
export async function POST(request: Request) {
  try {
    const body = (await request.json().catch(() => ({}))) as { companies?: unknown };
    if (!Array.isArray(body.companies) || !body.companies.length) {
      return Response.json({ error: "BAD_REQUEST", message: "ต้องส่งรายชื่อบริษัท 1–5 แห่ง" }, { status: 400 });
    }
    const companies: UniverseSecurity[] = [];
    for (const raw of body.companies.slice(0, 5)) {
      if (!raw || typeof raw !== "object") continue;
      const item = raw as Record<string, unknown>;
      try {
        const ticker = validateTicker(String(item.ticker ?? ""));
        const rawExchange = typeof item.exchange === "string" ? item.exchange.toUpperCase() : "OTHER";
        const exchange: UniverseExchange = EXCHANGES.has(rawExchange as UniverseExchange) ? (rawExchange as UniverseExchange) : "OTHER";
        companies.push({
          ticker,
          name: typeof item.name === "string" ? item.name.slice(0, 120) : ticker,
          cik: typeof item.cik === "string" ? item.cik.slice(0, 16) : "",
          exchange,
          securityType: "COMMON_STOCK",
          eligibility: "ELIGIBLE",
          reason: null,
        });
      } catch {
        /* skip invalid ticker */
      }
    }
    if (!companies.length) {
      return Response.json({ error: "BAD_REQUEST", message: "ไม่มีชื่อหุ้นที่ถูกต้อง" }, { status: 400 });
    }
    return Response.json(await evaluateEventWatchBatch(companies), {
      headers: { "Cache-Control": "private, no-store" },
    });
  } catch (error) {
    return Response.json(
      { error: "EVENT_SCAN_ERROR", message: error instanceof Error ? error.message : "สแกนไม่สำเร็จ" },
      { status: 503 },
    );
  }
}
