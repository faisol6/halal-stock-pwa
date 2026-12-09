import type { Catalyst, CatalystCategory } from "../../types/news.ts";
import type { DataSourceMeta } from "../../types/data-source.ts";

export type CatalystShortcut =
  | "all"
  | "hot"
  | "good"
  | "bad"
  | "ai"
  | "partnership"
  | "earnings"
  | "contract"
  | "product"
  | "fda"
  | "offering"
  | "guidance"
  | "ipo";

export const CATALYST_SHORTCUTS: Array<{
  value: CatalystShortcut;
  label: string;
}> = [
  { value: "all", label: "ทั้งหมด" },
  { value: "hot", label: "ประเด็นเด่น" },
  { value: "good", label: "เชิงบวก" },
  { value: "bad", label: "เชิงลบ" },
  { value: "ai", label: "AI" },
  { value: "partnership", label: "ความร่วมมือ" },
  { value: "earnings", label: "ผลประกอบการ" },
  { value: "contract", label: "สัญญา" },
  { value: "product", label: "ผลิตภัณฑ์" },
  { value: "fda", label: "FDA" },
  { value: "offering", label: "เพิ่มทุน" },
  { value: "guidance", label: "แนวโน้มธุรกิจ" },
  { value: "ipo", label: "IPO" },
];

const categories: Partial<Record<CatalystShortcut, CatalystCategory>> = {
  ai: "AI",
  partnership: "PARTNERSHIP",
  earnings: "EARNINGS",
  contract: "CONTRACT",
  product: "PRODUCT",
  fda: "FDA",
  offering: "OFFERING",
  guidance: "GUIDANCE",
  ipo: "IPO",
};

export function filterCatalysts(
  catalysts: Catalyst[],
  shortcut: CatalystShortcut,
) {
  if (shortcut === "all") return [...catalysts];
  if (shortcut === "hot") return catalysts.filter((item) => item.hot);
  if (shortcut === "good") {
    return catalysts.filter((item) => item.sentiment === "POSITIVE");
  }
  if (shortcut === "bad") {
    return catalysts.filter((item) => item.sentiment === "NEGATIVE");
  }

  const category = categories[shortcut];
  return catalysts.filter((item) => item.category === category);
}

export function prioritizeTicker(catalysts: Catalyst[], ticker: string | null) {
  if (!ticker) return [...catalysts];
  const normalized = ticker.toUpperCase();
  return [...catalysts].sort((left, right) => {
    const leftMatches = left.tickers.includes(normalized) ? 1 : 0;
    const rightMatches = right.tickers.includes(normalized) ? 1 : 0;
    return rightMatches - leftMatches;
  });
}

export function formatRelativeAge(
  publishedAt: string,
  now = new Date(),
) {
  const elapsedMs = Math.max(0, now.getTime() - new Date(publishedAt).getTime());
  const elapsedMinutes = Math.floor(elapsedMs / 60_000);
  if (elapsedMinutes < 60) return `${elapsedMinutes}m ago`;
  const elapsedHours = Math.floor(elapsedMinutes / 60);
  if (elapsedHours < 24) return `${elapsedHours}h ago`;
  return `${Math.floor(elapsedHours / 24)}d ago`;
}

export function getCatalystCopy(catalyst: Catalyst) {
  return {
    headline: catalyst.thaiHeadline ?? catalyst.headline,
    summary: catalyst.thaiSummary ?? catalyst.summary,
    englishHeadline: catalyst.headline,
    englishSummary: catalyst.summary,
  };
}

export function thaiTranslationUrl(catalyst: Pick<Catalyst, "headline" | "summary">) {
  const text = [catalyst.headline, catalyst.summary].filter(Boolean).join("\n\n").slice(0, 5000);
  return "https://translate.google.com/?" + new URLSearchParams({ sl: "auto", tl: "th", text, op: "translate" });
}

export function newsTrustLabel(meta: DataSourceMeta): "PUBLIC FEED" | "FRESH CACHE" | "STALE CACHE" | "MOCK FALLBACK" | "UNAVAILABLE" {
  if (meta.status === "LIVE" || meta.status === "DELAYED") return "PUBLIC FEED";
  if (meta.status === "FRESH_CACHE") return "FRESH CACHE";
  if (meta.status === "STALE_CACHE") return "STALE CACHE";
  if (meta.status === "MOCK_FALLBACK") return "MOCK FALLBACK";
  return "UNAVAILABLE";
}
