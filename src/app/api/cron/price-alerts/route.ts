import { pushServerStatus, runPriceAlertCron, verifyCronSecret } from "../../../../server/price-alerts-store.ts";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function handle(request: Request) {
  const status = pushServerStatus();
  if (!status.cronSecretConfigured) {
    return Response.json({ error: "CRON_SECRET_MISSING", message: "ยังไม่ได้ตั้ง CRON_SECRET ใน Vercel Env Vars" }, { status: 503 });
  }
  if (!verifyCronSecret(request)) {
    return Response.json({ error: "UNAUTHORIZED", message: "Invalid cron secret" }, { status: 401 });
  }
  if (!status.readyForBackgroundPush) {
    return Response.json({ error: "PUSH_NOT_CONFIGURED", status }, { status: 503 });
  }
  const force = new URL(request.url).searchParams.get("force") === "1";
  try {
    const summary = await runPriceAlertCron(force);
    return Response.json(summary, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return Response.json(
      { error: "CRON_ERROR", message: err instanceof Error ? err.message : "Cron check failed" },
      { status: 500 },
    );
  }
}

export async function GET(request: Request) {
  return handle(request);
}

export async function POST(request: Request) {
  return handle(request);
}
