import { fxService } from "../../../../server/fx-service.ts";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const refresh = new URL(request.url).searchParams.get("refresh") === "1";
  try {
    const envelope = await fxService.getUsdThb(refresh);
    const status = envelope.meta.status === "UNAVAILABLE" ? 503 : 200;
    return Response.json(envelope, { status });
  } catch {
    return Response.json({ error: "FX_UNAVAILABLE", message: "ดึงอัตราแลกเปลี่ยน USD/THB ไม่สำเร็จ" }, { status: 503 });
  }
}
