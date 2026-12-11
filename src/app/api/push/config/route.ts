import { pushServerStatus } from "../../../../server/price-alerts-store.ts";

export const runtime = "nodejs";

/** Public status & VAPID public key for the iPhone Web Push setup flow (no secrets exposed). */
export async function GET() {
  return Response.json(pushServerStatus(), {
    headers: { "Cache-Control": "no-store" },
  });
}
