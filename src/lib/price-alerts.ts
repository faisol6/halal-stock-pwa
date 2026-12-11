import type { Quote } from "../types/market.ts";

export type PriceAlertDirection = "BELOW" | "ABOVE";

export interface TargetPriceAlert {
  id: string;
  ticker: string;
  targetPrice: number;
  direction: PriceAlertDirection;
  /** Warn when price comes within this % of targetPrice (0 = exact hit only, max 10). */
  nearPercent: number;
  /** Also check Pre-Market / After-Hours prices when available. */
  includeExtendedHours: boolean;
  note: string;
  enabled: boolean;
  nearNotifiedAt: string | null;
  hitNotifiedAt: string | null;
  createdAt: string;
}

export interface TargetPriceAlertInput {
  ticker: string;
  targetPrice: number;
  direction: PriceAlertDirection;
  nearPercent?: number;
  includeExtendedHours?: boolean;
  note?: string;
}

export interface AlertPushMessage {
  kind: "NEAR" | "HIT";
  title: string;
  body: string;
  url: string;
  tag: string;
  effectivePrice: number;
  sessionLabel: string | null;
}

export const MAX_ALERTS_PER_DEVICE = 25;
export const NEAR_PERCENT_CHOICES = [0, 1, 1.5, 2, 3] as const;

const TICKER_RE = /^[A-Z][A-Z0-9.-]{0,9}$/;
const round = (v: number, d = 2) => Number(v.toFixed(d));
const fmtPrice = (v: number) => `$${v.toFixed(v < 1 ? 4 : 2)}`;

export function normalizeAlertInput(input: TargetPriceAlertInput): {
  ticker: string;
  targetPrice: number;
  direction: PriceAlertDirection;
  nearPercent: number;
  includeExtendedHours: boolean;
  note: string;
} {
  const ticker = String(input.ticker ?? "").trim().toUpperCase();
  if (!TICKER_RE.test(ticker)) throw new RangeError("ชื่อหุ้นไม่ถูกต้อง (เช่น NVDA, AAPL)");
  const targetPrice = Number(input.targetPrice);
  if (!Number.isFinite(targetPrice) || targetPrice <= 0 || targetPrice > 1_000_000) {
    throw new RangeError("ราคาเป้าหมายต้องมากกว่า 0");
  }
  const direction: PriceAlertDirection = input.direction === "ABOVE" ? "ABOVE" : "BELOW";
  const nearRaw = Number(input.nearPercent ?? 1);
  const nearPercent = Number.isFinite(nearRaw) ? Math.min(10, Math.max(0, round(nearRaw, 2))) : 1;
  const includeExtendedHours = input.includeExtendedHours !== false;
  const note = String(input.note ?? "").trim().slice(0, 120);
  return {
    ticker,
    targetPrice: round(targetPrice, targetPrice < 1 ? 4 : 2),
    direction,
    nearPercent,
    includeExtendedHours,
    note,
  };
}

/** Picks the freshest price for alert checking (regular, or AH/PM when enabled and present). */
export function effectiveAlertPrice(
  quote: Pick<Quote, "price" | "extendedHours">,
  includeExtendedHours: boolean,
): { price: number; sessionLabel: string | null } {
  if (includeExtendedHours && quote.extendedHours && Number.isFinite(quote.extendedHours.price) && quote.extendedHours.price > 0) {
    return {
      price: quote.extendedHours.price,
      sessionLabel: quote.extendedHours.session === "POST" ? "หลังตลาดปิด (AH)" : "ก่อนตลาดเปิด (PM)",
    };
  }
  return { price: quote.price, sessionLabel: null };
}

/**
 * Evaluates a user's target-price alert against the current price.
 * Returns a push notification payload ONLY when crossing into NEAR or HIT for the first time
 * (respecting `nearNotifiedAt` and `hitNotifiedAt` to prevent duplicate spam).
 */
export function evaluateTargetPriceAlert(
  alert: TargetPriceAlert,
  quote: Pick<Quote, "price" | "extendedHours">,
): AlertPushMessage | null {
  if (!alert.enabled) return null;
  const { price, sessionLabel } = effectiveAlertPrice(quote, alert.includeExtendedHours);
  if (!Number.isFinite(price) || price <= 0) return null;

  const target = alert.targetPrice;
  const distPct = ((price - target) / target) * 100;
  const isHit = alert.direction === "BELOW" ? price <= target : price >= target;
  const isNear =
    !isHit &&
    alert.nearPercent > 0 &&
    (alert.direction === "BELOW"
      ? price > target && distPct <= alert.nearPercent
      : price < target && Math.abs(distPct) <= alert.nearPercent);

  const sessionSuffix = sessionLabel ? ` · ${sessionLabel}` : "";
  const noteSuffix = alert.note ? ` · ${alert.note}` : "";
  const url = `/?ticker=${encodeURIComponent(alert.ticker)}#stock`;

  if (isHit && !alert.hitNotifiedAt) {
    const action = alert.direction === "BELOW" ? "ลงมาถึงราคาตั้งซื้อ" : "ขึ้นไปถึงราคาเป้าหมาย";
    return {
      kind: "HIT",
      title: `🎯 ${alert.ticker} ${action} ${fmtPrice(target)} แล้ว!`,
      body: `ราคาตอนนี้ ${fmtPrice(price)}${sessionSuffix}${noteSuffix}`,
      url,
      tag: `target-hit-${alert.id}`,
      effectivePrice: price,
      sessionLabel,
    };
  }

  if (isNear && !alert.nearNotifiedAt && !alert.hitNotifiedAt) {
    const gap = Math.abs(distPct).toFixed(1);
    const action = alert.direction === "BELOW" ? "ใกล้ถึงราคาตั้งซื้อ" : "ใกล้ถึงราคาเป้าหมาย";
    return {
      kind: "NEAR",
      title: `🔔 ${alert.ticker} ${action} ${fmtPrice(target)}`,
      body: `ตอนนี้ ${fmtPrice(price)} (ห่างอีก ${gap}%)${sessionSuffix}${noteSuffix}`,
      url,
      tag: `target-near-${alert.id}`,
      effectivePrice: price,
      sessionLabel,
    };
  }

  return null;
}

/** Distance percentage from current price to target (negative means price must drop; positive means price must rise). */
export function distanceToTargetPct(currentPrice: number | null, targetPrice: number): number | null {
  if (currentPrice === null || !Number.isFinite(currentPrice) || currentPrice <= 0 || targetPrice <= 0) return null;
  return round(((targetPrice - currentPrice) / currentPrice) * 100, 2);
}
