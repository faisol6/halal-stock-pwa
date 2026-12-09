// Walk-forward check of the Stage rules, support zones and the market filter on real daily bars from Yahoo.
// Usage: node --experimental-strip-types scripts/stage-backtest.mjs [TICKER ...] [--range=10y] [--out=report.md]
// Read-only: fetches public prices, writes nothing unless --out is given. No trading.
import { writeFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const { YahooProvider } = await import(new URL("server/providers/yahoo/yahoo-provider.ts", root));
const { ProviderHttpClient } = await import(new URL("server/providers/http-client.ts", root));
const { walkForwardStages, summarizeByPosture, walkForwardZones, summarizeGroups } = await import(new URL("lib/stage-backtest.ts", root));

// Winners and names that fell hard, across sectors, to soften (not remove) survivorship bias.
const DEFAULT = ["AAPL","MSFT","NVDA","AMD","MU","SNDK","WDC","STX","INTC","AVGO","TSLA","AMZN","GOOGL","META","NFLX","COST","WMT","KO","PEP","JNJ","PFE","MRNA","XOM","CVX","CAT","BA","DIS","NKE","SBUX","PLTR","SMCI","SOFI","RIVN","AXTI",
  "ORCL","CSCO","ADBE","CRM","QCOM","TXN","AMAT","HD","MCD","PG","UNH","LLY","MRK","ABBV","GE","UPS","F","T","VZ","PYPL","SNAP","ZM","DOCU","ETSY","ROKU","PTON","BYND","WBA","LUMN","M"];
const args = process.argv.slice(2);
const out = args.find((arg) => arg.startsWith("--out="))?.slice(6);
const range = args.find((arg) => arg.startsWith("--range="))?.slice(8) ?? "10y";
const tickers = args.filter((arg) => !arg.startsWith("--")).map((t) => t.toUpperCase());
const list = tickers.length ? tickers : DEFAULT;
const yahoo = new YahooProvider(new ProviderHttpClient({ timeoutMs: 20000, retryCount: 1 }));
const HORIZON = 13;

const spyBars = (await yahoo.getHistory("SPY", "1d", range)).data;
const spyStages = walkForwardStages("SPY", spyBars, [4, HORIZON]);
const market = new Map(spyStages.map((o) => [o.weekStart, o.posture]));

const observations = [], zoneObs = [], failed = [];
for (const ticker of list) {
  try {
    const bars = (await yahoo.getHistory(ticker, "1d", range)).data;
    observations.push(...walkForwardStages(ticker, bars, [4, HORIZON]));
    zoneObs.push(...walkForwardZones(ticker, bars, market, HORIZON));
    process.stderr.write(`${ticker} ✓ `);
  } catch (error) { failed.push(`${ticker}: ${error instanceof Error ? error.message : "failed"}`); }
}
process.stderr.write("\n");

const names = { ALLOW: "อนุญาตวางแผน (Stage 2 ยืนยัน)", WAIT: "รอ (Stage 1/3/ช่วงเปลี่ยน)", BLOCK: "บล็อก (Stage 4 / กำลังเปลี่ยน 3→4)" };
const head = "| กลุ่ม | จำนวนสัปดาห์ | หุ้น | เฉลี่ย | มัธยฐาน | สัปดาห์ที่บวก | แย่สุด | หลุดโซน* |";
const row = (label, s) => `| ${label} | ${s.count} | ${s.tickers} | ${s.meanPct}% | ${s.medianPct}% | ${s.positivePct}% | ${s.worstPct}% | ${s.brokeZonePct ?? "—"}${s.brokeZonePct === null ? "" : "%"} |`;
const lines = [];
for (const horizon of [4, HORIZON]) {
  lines.push(`\n### ผลตอบแทน ${horizon} สัปดาห์ถัดไป แยกตาม Stage`, "", "| สถานะ | จำนวนสัปดาห์ | เฉลี่ย | มัธยฐาน | สัปดาห์ที่บวก | แย่สุด | ดีสุด |", "|---|---:|---:|---:|---:|---:|---:|");
  for (const s of summarizeByPosture(observations, horizon)) lines.push(`| ${names[s.posture]} | ${s.count} | ${s.meanPct}% | ${s.medianPct}% | ${s.positivePct}% | ${s.worstPct}% | ${s.bestPct}% |`);
}
const zoneNames = { IN_ZONE: "ราคาอยู่ในโซนรับ", NEAR: "ห่างโซนรับ ≤ 8%", FAR: "ห่างโซนรับ > 8% (ไล่ราคา)", NO_ZONE: "หาโซนรับไม่ได้" };
lines.push(`\n### Stage 2 ยืนยันแล้ว: ซื้อใกล้โซนรับ vs ไล่ราคา (${HORIZON} สัปดาห์)`, "", head, "|---|---:|---:|---:|---:|---:|---:|---:|");
for (const key of ["IN_ZONE", "NEAR", "FAR", "NO_ZONE"]) { const s = summarizeGroups(zoneObs, HORIZON, (o) => o.bucket).find((g) => g.group === key); if (s) lines.push(row(zoneNames[key], s)); }
lines.push(`\n### Stage 2 ยืนยันแล้ว: ตลาด (SPY) เป็นขาขึ้นด้วยหรือไม่ (${HORIZON} สัปดาห์)`, "", head, "|---|---:|---:|---:|---:|---:|---:|---:|");
for (const [key, label] of [["true", "SPY ก็อยู่ Stage 2 ยืนยัน"], ["false", "SPY ไม่อยู่ Stage 2 ยืนยัน"]]) { const s = summarizeGroups(zoneObs, HORIZON, (o) => o.marketAllow === null ? null : String(o.marketAllow)).find((g) => g.group === key); if (s) lines.push(row(label, s)); }
lines.push(`\n### รวมเงื่อนไข: Stage 2 + ใกล้โซน (≤ 8%) + SPY ขาขึ้น (${HORIZON} สัปดาห์)`, "", head, "|---|---:|---:|---:|---:|---:|---:|---:|");
for (const [key, label] of [["all", "ครบทุกข้อ"], ["rest", "Stage 2 แต่ไม่ครบข้ออื่น"]]) { const s = summarizeGroups(zoneObs, HORIZON, (o) => (o.bucket === "IN_ZONE" || o.bucket === "NEAR") && o.marketAllow ? "all" : "rest").find((g) => g.group === key); if (s) lines.push(row(label, s)); }

const spyAllow = spyStages.filter((o) => o.posture === "ALLOW").length, spyBlock = spyStages.filter((o) => o.posture === "BLOCK").length;
const weeks = observations.map((item) => item.weekStart).sort();
const report = [
  `ช่วงข้อมูล ${range} · ทดสอบ ${list.length - failed.length}/${list.length} หุ้น · ${observations.length} สัปดาห์ที่จัด Stage ได้ · ${weeks[0] ?? "-"} ถึง ${weeks.at(-1) ?? "-"}`,
  `SPY: Stage 2 ยืนยัน ${spyAllow} สัปดาห์ · บล็อก ${spyBlock} สัปดาห์ จาก ${spyStages.length}`,
  ...lines,
  "", "*หลุดโซน = ใน 13 สัปดาห์ถัดไปราคาต่ำสุดลงไปต่ำกว่าขอบล่างของโซนรับเกิน 2% (คือจุดที่แผนควรตัดขาดทุน)",
  failed.length ? `\nดึงไม่ได้: ${failed.join("; ")}` : "",
].join("\n");
console.log(report);
if (out) { writeFileSync(out, report + "\n", "utf8"); console.log(`\nบันทึกที่ ${out}`); }
