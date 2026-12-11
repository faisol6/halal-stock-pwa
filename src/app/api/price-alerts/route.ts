import type { TargetPriceAlertInput } from "../../../lib/price-alerts.ts";
import {
  addDeviceAlert,
  deleteDeviceAlert,
  getDeviceState,
  resetDeviceAlert,
  validateDeviceCredentials,
} from "../../../server/price-alerts-store.ts";

export const runtime = "nodejs";

function errorResponse(err: unknown) {
  const msg = err instanceof Error ? err.message : "ดำเนินการไม่สำเร็จ";
  if (msg === "REDIS_NOT_CONFIGURED") {
    return Response.json({ error: msg, message: "ยังไม่ได้เชื่อมต่อ Upstash Redis ใน Vercel" }, { status: 503 });
  }
  if (msg === "UNAUTHORIZED_DEVICE") {
    return Response.json({ error: msg, message: "ยืนยันอุปกรณ์ไม่ผ่าน" }, { status: 401 });
  }
  if (err instanceof RangeError) {
    return Response.json({ error: "INVALID_INPUT", message: msg }, { status: 400 });
  }
  return Response.json({ error: "PRICE_ALERT_ERROR", message: msg }, { status: 500 });
}

export async function GET(request: Request) {
  try {
    const { deviceId, deviceSecret } = validateDeviceCredentials(
      request.headers.get("x-device-id"),
      request.headers.get("x-device-secret"),
    );
    return Response.json(await getDeviceState(deviceId, deviceSecret), { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    return errorResponse(err);
  }
}

export async function POST(request: Request) {
  try {
    const { deviceId, deviceSecret } = validateDeviceCredentials(
      request.headers.get("x-device-id"),
      request.headers.get("x-device-secret"),
    );
    const body = (await request.json().catch(() => null)) as TargetPriceAlertInput | null;
    if (!body) throw new RangeError("ข้อมูลไม่ครบถ้วน");
    return Response.json(await addDeviceAlert(deviceId, deviceSecret, body));
  } catch (err) {
    return errorResponse(err);
  }
}

export async function PATCH(request: Request) {
  try {
    const { deviceId, deviceSecret } = validateDeviceCredentials(
      request.headers.get("x-device-id"),
      request.headers.get("x-device-secret"),
    );
    const body = (await request.json().catch(() => null)) as { id?: string } | null;
    if (!body?.id) throw new RangeError("ต้องระบุ id ของรายการแจ้งเตือน");
    return Response.json(await resetDeviceAlert(deviceId, deviceSecret, body.id));
  } catch (err) {
    return errorResponse(err);
  }
}

export async function DELETE(request: Request) {
  try {
    const { deviceId, deviceSecret } = validateDeviceCredentials(
      request.headers.get("x-device-id"),
      request.headers.get("x-device-secret"),
    );
    const id = new URL(request.url).searchParams.get("id");
    if (!id) throw new RangeError("ต้องระบุ id ของรายการแจ้งเตือน");
    return Response.json(await deleteDeviceAlert(deviceId, deviceSecret, id));
  } catch (err) {
    return errorResponse(err);
  }
}
