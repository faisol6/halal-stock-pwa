import {
  registerDevicePush,
  unregisterDevicePush,
  validateDeviceCredentials,
} from "../../../../server/price-alerts-store.ts";

export const runtime = "nodejs";

function errorResponse(err: unknown) {
  const msg = err instanceof Error ? err.message : "ไม่สำเร็จ";
  if (msg === "REDIS_NOT_CONFIGURED") {
    return Response.json({ error: msg, message: "ยังไม่ได้เชื่อมต่อ Upstash Redis ใน Vercel" }, { status: 503 });
  }
  if (msg === "UNAUTHORIZED_DEVICE") {
    return Response.json({ error: msg, message: "ยืนยันอุปกรณ์ไม่ผ่าน" }, { status: 401 });
  }
  if (err instanceof RangeError) {
    return Response.json({ error: "INVALID_INPUT", message: msg }, { status: 400 });
  }
  return Response.json({ error: "PUSH_SUBSCRIBE_ERROR", message: msg }, { status: 500 });
}

export async function POST(request: Request) {
  try {
    const { deviceId, deviceSecret } = validateDeviceCredentials(
      request.headers.get("x-device-id"),
      request.headers.get("x-device-secret"),
    );
    const body = (await request.json().catch(() => null)) as { subscription?: unknown } | null;
    return Response.json(await registerDevicePush(deviceId, deviceSecret, body?.subscription));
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
    return Response.json(await unregisterDevicePush(deviceId, deviceSecret));
  } catch (err) {
    return errorResponse(err);
  }
}
