import {
  sendTestPushToDevice,
  validateDeviceCredentials,
} from "../../../../server/price-alerts-store.ts";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { deviceId, deviceSecret } = validateDeviceCredentials(
      request.headers.get("x-device-id"),
      request.headers.get("x-device-secret"),
    );
    return Response.json(await sendTestPushToDevice(deviceId, deviceSecret));
  } catch (err) {
    const msg = err instanceof Error ? err.message : "ส่งแจ้งเตือนทดสอบไม่สำเร็จ";
    const status = msg === "REDIS_NOT_CONFIGURED" || msg === "VAPID_NOT_CONFIGURED" ? 503 : msg === "UNAUTHORIZED_DEVICE" ? 401 : err instanceof RangeError ? 400 : 500;
    return Response.json({ error: "PUSH_TEST_ERROR", message: msg }, { status });
  }
}
