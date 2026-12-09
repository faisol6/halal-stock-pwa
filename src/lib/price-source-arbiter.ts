export interface RealtimePriceEvent {
  ticker: string;
  price: number;
  eventTime: string;
  source?: string;
  receivedAt?: string;
}

export interface YahooPriceReference {
  ticker: string;
  price: number;
  eventTime: string;
  volume: number | null;
}

export interface DisplayPriceSource {
  ticker: string;
  price: number;
  eventTime: string;
  label: "REALTIME · IEX" | "DELAYED · MARKET-WIDE";
  volume: number | null;
}

export interface DisplayPrice {
  chosen: DisplayPriceSource | null;
  alternate: DisplayPriceSource | null;
}

const valid = (eventTime: string, maxAgeMs: number, nowMs: number): boolean => {
  const time = Date.parse(eventTime);
  const age = nowMs - time;
  return Number.isFinite(time) && age >= -60_000 && age <= maxAgeMs;
};

export function chooseDisplayPrice({
  iex,
  yahoo,
  now,
}: {
  iex: RealtimePriceEvent | null;
  yahoo: YahooPriceReference | null;
  now: Date;
}): DisplayPrice {
  const nowMs = now.getTime();
  const candidates: DisplayPriceSource[] = [];
  if (
    iex &&
    Number.isFinite(iex.price) &&
    iex.price > 0 &&
    valid(iex.eventTime, 30_000, nowMs)
  ) {
    candidates.push({
      ticker: iex.ticker,
      price: iex.price,
      eventTime: iex.eventTime,
      label: "REALTIME · IEX",
      volume: null,
    });
  }
  if (
    yahoo &&
    Number.isFinite(yahoo.price) &&
    yahoo.price > 0 &&
    valid(yahoo.eventTime, 15 * 60_000, nowMs)
  ) {
    candidates.push({
      ticker: yahoo.ticker,
      price: yahoo.price,
      eventTime: yahoo.eventTime,
      label: "DELAYED · MARKET-WIDE",
      volume: yahoo.volume,
    });
  }
  candidates.sort((left, right) => Date.parse(right.eventTime) - Date.parse(left.eventTime));
  return { chosen: candidates[0] ?? null, alternate: candidates[1] ?? null };
}
