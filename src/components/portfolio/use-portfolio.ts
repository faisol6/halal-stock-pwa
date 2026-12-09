"use client";
import { useEffect, useState, useSyncExternalStore } from "react";
import { emptyPwaData, PWA_DATA_EVENT, readPwaData, type PwaLocalData } from "../../lib/client-store";
import type { PriceZonesResponse } from "../../server/price-zones-service";
import { fetchLevels, peekLevelsCache } from "../../services/http/levels-cache";
import { fetchFxRate, peekFxRate } from "../../services/http/fx-client";
import type { FxRatePayload } from "../../server/fx-service";
import type { DataEnvelope } from "../../types/data-source";

const SERVER_SNAPSHOT: PwaLocalData = emptyPwaData(new Date("2026-01-01T00:00:00.000Z"));
let cachedSnapshot: PwaLocalData | null = null;

function getClientSnapshot(): PwaLocalData {
  if (typeof window === "undefined") return SERVER_SNAPSHOT;
  if (!cachedSnapshot) cachedSnapshot = readPwaData();
  return cachedSnapshot;
}

function subscribeLocalData(notify: () => void) {
  const onCustom = (event: Event) => {
    cachedSnapshot = (event as CustomEvent<PwaLocalData>).detail;
    notify();
  };
  const onStorage = () => {
    cachedSnapshot = readPwaData();
    notify();
  };
  window.addEventListener(PWA_DATA_EVENT, onCustom);
  window.addEventListener("storage", onStorage);
  return () => {
    window.removeEventListener(PWA_DATA_EVENT, onCustom);
    window.removeEventListener("storage", onStorage);
  };
}

/** Browser-stored personal Watchlist, Halal reviews, planner settings, and checklists synced across panels. */
export function useLocalData(): PwaLocalData {
  return useSyncExternalStore(subscribeLocalData, getClientSnapshot, () => SERVER_SNAPSHOT);
}

/** Shared live USD/THB reference rate from Yahoo Finance (THB=X), cached on client and server. */
export function useFxRate() {
  const [envelope, setEnvelope] = useState<DataEnvelope<FxRatePayload> | null>(() => (typeof window === "undefined" ? null : peekFxRate()));
  const [loading, setLoading] = useState(() => (typeof window === "undefined" ? false : !peekFxRate()));
  useEffect(() => {
    let alive = true;
    fetchFxRate()
      .then((data) => { if (alive) setEnvelope(data); })
      .catch(() => { /* FX is optional reference; manual rate still works */ })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, []);
  const refresh = () => {
    setLoading(true);
    void fetchFxRate(true).then(setEnvelope).catch(() => undefined).finally(() => setLoading(false));
  };
  return { rate: envelope?.data?.rate ?? null, asOf: envelope?.data?.asOf ?? null, status: envelope?.meta.status ?? null, loading, refresh };
}

export type LevelsState = { status: "loading" } | { status: "ready"; data: PriceZonesResponse } | { status: "error"; message: string };

/** Fetch the stock-page checklist for many tickers, three at a time, sharing the client levels cache. */
export function useLevelsBatch(tickers: string[], revision: number, concurrency = 3) {
  const [states, setStates] = useState<Record<string, LevelsState>>({});
  const key = tickers.join(",");
  useEffect(() => {
    const list = key ? key.split(",") : [];
    const controller = new AbortController();
    const force = revision > 0;
    const initial: Record<string, LevelsState> = {};
    const toFetch: string[] = [];
    for (const ticker of list) {
      const cached = force ? null : peekLevelsCache(ticker, "swing");
      if (cached) initial[ticker] = { status: "ready", data: cached };
      else { initial[ticker] = { status: "loading" }; toFetch.push(ticker); }
    }
    setStates(initial);
    let cursor = 0;
    const worker = async () => {
      while (cursor < toFetch.length && !controller.signal.aborted) {
        const ticker = toFetch[cursor++];
        try {
          const data = await fetchLevels(ticker, "swing", { force, signal: controller.signal });
          setStates((current) => ({ ...current, [ticker]: { status: "ready", data } }));
        } catch (error) {
          if (controller.signal.aborted) return;
          setStates((current) => ({ ...current, [ticker]: { status: "error", message: error instanceof Error ? error.message : "โหลดไม่สำเร็จ" } }));
        }
      }
    };
    void Promise.all(Array.from({ length: Math.min(concurrency, toFetch.length) }, worker));
    return () => controller.abort();
  }, [key, revision, concurrency]);
  return states;
}
