import type { DataEnvelope } from "../../types/data-source.ts";
import type { FxRatePayload } from "../../server/fx-service.ts";

const CLIENT_TTL_MS = 10 * 60_000;

let cached: { value: DataEnvelope<FxRatePayload>; expiresAt: number } | null = null;
let inflight: Promise<DataEnvelope<FxRatePayload>> | null = null;

export function peekFxRate(): DataEnvelope<FxRatePayload> | null {
  return cached && Date.now() < cached.expiresAt ? cached.value : null;
}

export async function fetchFxRate(force = false): Promise<DataEnvelope<FxRatePayload>> {
  if (!force) {
    const existing = peekFxRate();
    if (existing) return existing;
    if (inflight) return inflight;
  }
  const task = fetch(force ? "/api/live/fx?refresh=1" : "/api/live/fx")
    .then(async (response) => {
      if (!response.ok) throw new Error("ดึงอัตราแลกเปลี่ยนไม่สำเร็จ");
      const envelope = (await response.json()) as DataEnvelope<FxRatePayload>;
      cached = { value: envelope, expiresAt: Date.now() + CLIENT_TTL_MS };
      return envelope;
    })
    .finally(() => {
      if (inflight === task) inflight = null;
    });
  inflight = task;
  return task;
}
