import type { UniverseExchange, UniverseSecurity } from "../../../types/universe.ts";
import { validateTicker } from "../../config.ts";

const exchangeMap: Record<string, UniverseExchange> = {
  Nasdaq: "NASDAQ",
  NYSE: "NYSE",
  "NYSE American": "NYSEAMERICAN",
  OTC: "OTC",
};

function classify(name: string, exchange: UniverseExchange): Pick<UniverseSecurity, "securityType" | "eligibility" | "reason"> {
  if (exchange === "OTC" || exchange === "OTHER") {
    return { securityType: "COMMON_STOCK", eligibility: "EXCLUDED", reason: "Unsupported exchange" };
  }
  if (/\b(ETF|FUND)\b/i.test(name)) {
    return { securityType: "FUND_OR_ETF", eligibility: "EXCLUDED", reason: "Fund or ETF" };
  }
  if (/\b(WARRANT|PREFERRED|DEPOSITARY SHARE)S?\b/i.test(name)) {
    return { securityType: "WARRANT_OR_PREFERRED", eligibility: "EXCLUDED", reason: "Unsupported security type" };
  }
  if (/\b(ACQUISITION|BLANK CHECK)\b/i.test(name)) {
    return { securityType: "AMBIGUOUS", eligibility: "REVIEW", reason: "Ambiguous operating-company status" };
  }
  return { securityType: "COMMON_STOCK", eligibility: "ELIGIBLE", reason: null };
}

export function normalizeSecUniverse(payload: unknown): UniverseSecurity[] {
  if (typeof payload !== "object" || payload === null || Array.isArray(payload)) throw new TypeError("SEC universe root is invalid");
  const root = payload as Record<string, unknown>;
  if (!Array.isArray(root.fields) || !Array.isArray(root.data)) throw new TypeError("SEC universe root is invalid");
  const fields = root.fields;
  const expected = ["cik", "name", "ticker", "exchange"];
  if (expected.some((field, index) => fields[index] !== field)) throw new TypeError("SEC universe fields are invalid");

  const seen = new Set<string>();
  const result: UniverseSecurity[] = [];
  for (const candidate of root.data) {
    if (!Array.isArray(candidate) || candidate.length < 4) throw new TypeError("SEC universe row is invalid");
    const [rawCik, rawName, rawTicker, rawExchange] = candidate;
    if ((!Number.isInteger(rawCik) && typeof rawCik !== "string") || typeof rawName !== "string" || typeof rawTicker !== "string" || (rawExchange !== null && typeof rawExchange !== "string")) {
      throw new TypeError("SEC universe row is invalid");
    }
    const cikDigits = String(rawCik);
    if (!/^\d{1,10}$/.test(cikDigits)) throw new TypeError("SEC universe CIK is invalid");
    const ticker = validateTicker(rawTicker);
    if (seen.has(ticker)) continue;
    seen.add(ticker);
    const exchange = rawExchange === null ? "OTHER" : exchangeMap[rawExchange] ?? "OTHER";
    const classification = classify(rawName, exchange);
    result.push({ ticker, name: rawName.trim(), cik: cikDigits.padStart(10, "0"), exchange, ...classification });
  }
  return result;
}
