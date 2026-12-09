import { listEventWatchUniverse } from "../../../../../server/event-watch/event-watch-runtime.ts";

export const runtime = "nodejs";

/** Returns the prioritized company universe for client-driven stateless Event Watch scanning. */
export async function GET() {
  try {
    const universe = await listEventWatchUniverse();
    return Response.json(
      { universe, generatedAt: new Date().toISOString() },
      { headers: { "Cache-Control": "public, s-maxage=600, stale-while-revalidate=1200" } },
    );
  } catch (error) {
    return Response.json(
      { error: "UNIVERSE_ERROR", message: error instanceof Error ? error.message : "โหลดรายชื่อบริษัทไม่สำเร็จ" },
      { status: 503 },
    );
  }
}
