import { createHash, randomUUID, timingSafeEqual } from "node:crypto";
import { sendNotification, setVapidDetails, type PushSubscription as WebPushSubscription } from "web-push";
import {
  evaluateTargetPriceAlert,
  MAX_ALERTS_PER_DEVICE,
  normalizeAlertInput,
  type TargetPriceAlert,
  type TargetPriceAlertInput,
} from "../lib/price-alerts.ts";
import { isUsEquityExtendedOrOpen } from "../lib/us-equity-session.ts";
import type { Quote } from "../types/market.ts";
import { liveTerminalService } from "./terminal-service.ts";

const DEVICES_SET_KEY = "pwa:price-alerts:devices:v1";
const deviceKey = (deviceId: string) => `pwa:price-alerts:dev:v1:${deviceId}`;
const DEVICE_ID_RE = /^[a-zA-Z0-9_-]{8,64}$/;
const REAL = new Set(["LIVE", "DELAYED", "FRESH_CACHE", "STALE_CACHE"]);

export interface StoredDeviceRecord {
  deviceId: string;
  secretHash: string;
  subscription: WebPushSubscription | null;
  alerts: TargetPriceAlert[];
  updatedAt: string;
}

export interface PushServerStatus {
  redisConfigured: boolean;
  vapidConfigured: boolean;
  cronSecretConfigured: boolean;
  readyForBackgroundPush: boolean;
  vapidPublicKey: string | null;
}

function redisConfig() {
  const url = (process.env.UPSTASH_REDIS_REST_URL ?? process.env.KV_REST_API_URL ?? "").trim().replace(/\/$/, "");
  const token = (process.env.UPSTASH_REDIS_REST_TOKEN ?? process.env.KV_REST_API_TOKEN ?? "").trim();
  return url && token ? { url, token } : null;
}

function vapidConfig() {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? process.env.VAPID_PUBLIC_KEY ?? "").trim();
  const privateKey = (process.env.VAPID_PRIVATE_KEY ?? "").trim();
  const subject = (process.env.VAPID_SUBJECT ?? "mailto:alerts@halal-stock-pwa.vercel.app").trim();
  return publicKey && privateKey ? { publicKey, privateKey, subject } : null;
}

export function pushServerStatus(): PushServerStatus {
  const redis = Boolean(redisConfig());
  const vapid = vapidConfig();
  const cron = Boolean((process.env.CRON_SECRET ?? "").trim());
  return {
    redisConfigured: redis,
    vapidConfigured: Boolean(vapid),
    cronSecretConfigured: cron,
    readyForBackgroundPush: redis && Boolean(vapid),
    vapidPublicKey: vapid?.publicKey ?? null,
  };
}

function hashSecret(secret: string): string {
  return createHash("sha256").update(secret).digest("hex");
}

function secretsMatch(expectedHash: string, providedSecret: string): boolean {
  const actual = Buffer.from(hashSecret(providedSecret), "utf8");
  const expected = Buffer.from(expectedHash, "utf8");
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

export function validateDeviceCredentials(deviceId: string | null, deviceSecret: string | null): { deviceId: string; deviceSecret: string } {
  const id = (deviceId ?? "").trim();
  const secret = (deviceSecret ?? "").trim();
  if (!DEVICE_ID_RE.test(id) || secret.length < 16 || secret.length > 128) {
    throw new RangeError("ข้อมูลอุปกรณ์ไม่ถูกต้อง");
  }
  return { deviceId: id, deviceSecret: secret };
}

export function verifyCronSecret(request: Request): boolean {
  const expected = (process.env.CRON_SECRET ?? "").trim();
  if (!expected) return false;
  const auth = request.headers.get("authorization") ?? "";
  const bearer = auth.toLowerCase().startsWith("bearer ") ? auth.slice(7).trim() : "";
  const querySecret = new URL(request.url).searchParams.get("secret")?.trim() ?? "";
  const candidate = bearer || querySecret;
  if (!candidate) return false;
  const a = Buffer.from(candidate, "utf8");
  const b = Buffer.from(expected, "utf8");
  return a.length === b.length && timingSafeEqual(a, b);
}

async function redisCmd<T = unknown>(command: unknown[]): Promise<T> {
  const cfg = redisConfig();
  if (!cfg) throw new Error("REDIS_NOT_CONFIGURED");
  const res = await fetch(cfg.url, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${cfg.token}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(command),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!res.ok) throw new Error(`Upstash Redis HTTP ${res.status}`);
  const body = (await res.json()) as { result?: T; error?: string };
  if (body.error) throw new Error(`Upstash Redis: ${body.error}`);
  return body.result as T;
}

async function readDeviceRecord(deviceId: string): Promise<StoredDeviceRecord | null> {
  const raw = await redisCmd<string | null>(["GET", deviceKey(deviceId)]);
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as StoredDeviceRecord;
    return parsed && typeof parsed.secretHash === "string" && Array.isArray(parsed.alerts) ? parsed : null;
  } catch {
    return null;
  }
}

async function writeDeviceRecord(record: StoredDeviceRecord): Promise<void> {
  const hasActiveAlerts = record.alerts.some((a) => a.enabled);
  await redisCmd(["SET", deviceKey(record.deviceId), JSON.stringify(record)]);
  if (hasActiveAlerts && record.subscription) {
    await redisCmd(["SADD", DEVICES_SET_KEY, record.deviceId]);
  } else {
    await redisCmd(["SREM", DEVICES_SET_KEY, record.deviceId]);
  }
}

async function loadOrInitAuthorizedRecord(deviceId: string, deviceSecret: string): Promise<StoredDeviceRecord> {
  const existing = await readDeviceRecord(deviceId);
  if (existing) {
    if (!secretsMatch(existing.secretHash, deviceSecret)) {
      throw new Error("UNAUTHORIZED_DEVICE");
    }
    return existing;
  }
  return {
    deviceId,
    secretHash: hashSecret(deviceSecret),
    subscription: null,
    alerts: [],
    updatedAt: new Date().toISOString(),
  };
}

function sanitizeSubscription(input: unknown): WebPushSubscription {
  if (!input || typeof input !== "object") throw new RangeError("Push subscription ไม่ถูกต้อง");
  const sub = input as Record<string, unknown>;
  const endpoint = typeof sub.endpoint === "string" ? sub.endpoint.trim() : "";
  const keys = sub.keys && typeof sub.keys === "object" ? (sub.keys as Record<string, unknown>) : null;
  const p256dh = typeof keys?.p256dh === "string" ? keys.p256dh.trim() : "";
  const auth = typeof keys?.auth === "string" ? keys.auth.trim() : "";
  if (!endpoint.startsWith("https://") || !p256dh || !auth) {
    throw new RangeError("Push subscription ไม่ครบถ้วน");
  }
  return { endpoint, keys: { p256dh, auth } };
}

async function sendWebPush(subscription: WebPushSubscription, payload: { title: string; body: string; url: string; tag: string }): Promise<"SENT" | "EXPIRED" | "FAILED"> {
  const vapid = vapidConfig();
  if (!vapid) throw new Error("VAPID_NOT_CONFIGURED");
  setVapidDetails(vapid.subject, vapid.publicKey, vapid.privateKey);
  try {
    await sendNotification(subscription, JSON.stringify(payload), { TTL: 60 * 30, urgency: "high" });
    return "SENT";
  } catch (err: unknown) {
    const statusCode = typeof err === "object" && err !== null && "statusCode" in err ? Number((err as { statusCode?: unknown }).statusCode) : 0;
    if (statusCode === 404 || statusCode === 410) return "EXPIRED";
    return "FAILED";
  }
}

export async function getDeviceState(deviceId: string, deviceSecret: string) {
  const record = await loadOrInitAuthorizedRecord(deviceId, deviceSecret);
  return { alerts: record.alerts, subscribed: Boolean(record.subscription), updatedAt: record.updatedAt };
}

export async function registerDevicePush(deviceId: string, deviceSecret: string, subscriptionInput: unknown) {
  const subscription = sanitizeSubscription(subscriptionInput);
  const record = await loadOrInitAuthorizedRecord(deviceId, deviceSecret);
  record.subscription = subscription;
  record.updatedAt = new Date().toISOString();
  await writeDeviceRecord(record);
  return { subscribed: true, alertCount: record.alerts.length };
}

export async function unregisterDevicePush(deviceId: string, deviceSecret: string) {
  const record = await loadOrInitAuthorizedRecord(deviceId, deviceSecret);
  record.subscription = null;
  record.updatedAt = new Date().toISOString();
  await writeDeviceRecord(record);
  return { subscribed: false };
}

export async function addDeviceAlert(deviceId: string, deviceSecret: string, input: TargetPriceAlertInput) {
  const clean = normalizeAlertInput(input);
  const record = await loadOrInitAuthorizedRecord(deviceId, deviceSecret);
  if (record.alerts.length >= MAX_ALERTS_PER_DEVICE) {
    throw new RangeError(`ตั้งแจ้งเตือนได้สูงสุด ${MAX_ALERTS_PER_DEVICE} รายการต่อเครื่อง`);
  }
  const now = new Date().toISOString();
  const created: TargetPriceAlert = {
    id: randomUUID(),
    ...clean,
    enabled: true,
    nearNotifiedAt: null,
    hitNotifiedAt: null,
    createdAt: now,
  };
  record.alerts = [created, ...record.alerts];
  record.updatedAt = now;
  await writeDeviceRecord(record);
  return { alert: created, alerts: record.alerts };
}

export async function resetDeviceAlert(deviceId: string, deviceSecret: string, alertId: string) {
  const record = await loadOrInitAuthorizedRecord(deviceId, deviceSecret);
  record.alerts = record.alerts.map((a) =>
    a.id === alertId ? { ...a, enabled: true, nearNotifiedAt: null, hitNotifiedAt: null } : a,
  );
  record.updatedAt = new Date().toISOString();
  await writeDeviceRecord(record);
  return { alerts: record.alerts };
}

export async function deleteDeviceAlert(deviceId: string, deviceSecret: string, alertId: string) {
  const record = await loadOrInitAuthorizedRecord(deviceId, deviceSecret);
  record.alerts = record.alerts.filter((a) => a.id !== alertId);
  record.updatedAt = new Date().toISOString();
  await writeDeviceRecord(record);
  return { alerts: record.alerts };
}

export async function sendTestPushToDevice(deviceId: string, deviceSecret: string) {
  const record = await loadOrInitAuthorizedRecord(deviceId, deviceSecret);
  if (!record.subscription) throw new RangeError("ยังไม่ได้เปิดแจ้งเตือนบนอุปกรณ์นี้");
  const result = await sendWebPush(record.subscription, {
    title: "✓ แจ้งเตือน Halal Stock พร้อมใช้งาน!",
    body: "เมื่อหุ้นใกล้ถึงหรือแตะราคาที่คุณตั้งไว้ ระบบจะเด้งแจ้งเตือนเข้าหน้าจอ iPhone ทันที",
    url: "/",
    tag: "test-push",
  });
  if (result === "EXPIRED") {
    record.subscription = null;
    record.updatedAt = new Date().toISOString();
    await writeDeviceRecord(record);
    throw new Error("การลงทะเบียนแจ้งเตือนหมดอายุ — กรุณากดเปิดแจ้งเตือนใหม่อีกครั้ง");
  }
  if (result !== "SENT") throw new Error("ส่งแจ้งเตือนทดสอบไม่สำเร็จ กรุณาตรวจคีย์ VAPID");
  return { sent: true };
}

export interface CronRunSummary {
  skippedMarketClosed: boolean;
  devicesChecked: number;
  tickersChecked: number;
  notificationsSent: number;
  expiredSubscriptionsCleared: number;
  checkedAt: string;
}

/** Checks all active target-price alerts across devices and sends iPhone Web Push notifications. */
export async function runPriceAlertCron(force = false, now = new Date()): Promise<CronRunSummary> {
  const checkedAt = now.toISOString();
  if (!force && !isUsEquityExtendedOrOpen(now)) {
    return {
      skippedMarketClosed: true,
      devicesChecked: 0,
      tickersChecked: 0,
      notificationsSent: 0,
      expiredSubscriptionsCleared: 0,
      checkedAt,
    };
  }

  const deviceIds = (await redisCmd<string[]>(["SMEMBERS", DEVICES_SET_KEY])) ?? [];
  if (!deviceIds.length) {
    return { skippedMarketClosed: false, devicesChecked: 0, tickersChecked: 0, notificationsSent: 0, expiredSubscriptionsCleared: 0, checkedAt };
  }

  const records: StoredDeviceRecord[] = [];
  const tickers = new Set<string>();
  for (const id of deviceIds) {
    const rec = await readDeviceRecord(id);
    if (!rec || !rec.subscription || !rec.alerts.some((a) => a.enabled && !a.hitNotifiedAt)) {
      await redisCmd(["SREM", DEVICES_SET_KEY, id]);
      continue;
    }
    records.push(rec);
    for (const a of rec.alerts) {
      if (a.enabled && !a.hitNotifiedAt) tickers.add(a.ticker);
    }
  }

  // Deduplicate quote lookups across all devices (max 4 concurrent requests).
  const tickerList = [...tickers];
  const quotes = new Map<string, Quote>();
  let cursor = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, tickerList.length) }, async () => {
      while (cursor < tickerList.length) {
        const ticker = tickerList[cursor++]!;
        try {
          const env = await liveTerminalService.getQuote(ticker, true);
          if (env.data && REAL.has(env.meta.status)) quotes.set(ticker, env.data);
        } catch {
          /* skip single quote failure */
        }
      }
    }),
  );

  let notificationsSent = 0;
  let expiredSubscriptionsCleared = 0;

  for (const rec of records) {
    if (!rec.subscription) continue;
    let dirty = false;
    let subscriptionExpired = false;

    for (const alert of rec.alerts) {
      const quote = quotes.get(alert.ticker);
      if (!quote) continue;
      const msg = evaluateTargetPriceAlert(alert, quote);
      if (!msg) continue;

      const status = await sendWebPush(rec.subscription, {
        title: msg.title,
        body: msg.body,
        url: msg.url,
        tag: msg.tag,
      });

      if (status === "SENT") {
        notificationsSent++;
        if (msg.kind === "HIT") {
          alert.hitNotifiedAt = checkedAt;
          alert.nearNotifiedAt = alert.nearNotifiedAt ?? checkedAt;
        } else {
          alert.nearNotifiedAt = checkedAt;
        }
        dirty = true;
      } else if (status === "EXPIRED") {
        subscriptionExpired = true;
        break;
      }
    }

    if (subscriptionExpired) {
      rec.subscription = null;
      rec.updatedAt = checkedAt;
      await writeDeviceRecord(rec);
      expiredSubscriptionsCleared++;
    } else if (dirty) {
      rec.updatedAt = checkedAt;
      await writeDeviceRecord(rec);
    }
  }

  return {
    skippedMarketClosed: false,
    devicesChecked: records.length,
    tickersChecked: tickerList.length,
    notificationsSent,
    expiredSubscriptionsCleared,
    checkedAt,
  };
}
