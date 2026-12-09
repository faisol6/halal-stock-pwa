// Simulates real trades with stops for the Stage 2 / support-zone rules on daily bars from Yahoo.
// Usage: node --experimental-strip-types scripts/trade-simulation.mjs [TICKER ...] [--range=10y] [--out=report.md]
// Read-only: fetches public prices; writes nothing unless --out is given. No trading.
import { writeFileSync } from "node:fs";

const root = new URL("../src/", import.meta.url);
const { YahooProvider } = await import(new URL("server/providers/yahoo/yahoo-provider.ts", root));
const { ProviderHttpClient } = await import(new URL("server/providers/http-client.ts", root));
const { simulateTrades, summarizeStrategies, STRATEGIES } = await import(new URL("lib/trade-simulation.ts", root));

const DEFAULT = ["AAPL","MSFT","NVDA","AMD","MU","SNDK","WDC","STX","INTC","AVGO","TSLA","AMZN","GOOGL","META","NFLX","COST","WMT","KO","PEP","JNJ","PFE","MRNA","XOM","CVX","CAT","BA","DIS","NKE","SBUX","PLTR","SMCI","SOFI","RIVN","AXTI",
  "ORCL","CSCO","ADBE","CRM","QCOM","TXN","AMAT","HD","MCD","PG","UNH","LLY","MRK","ABBV","GE","UPS","F","T","VZ","PYPL","SNAP","ZM","DOCU","ETSY","ROKU","PTON","BYND","LUMN","M"];
const args = process.argv.slice(2);
const out = args.find((a) => a.startsWith("--out="))?.slice(6);
const range = args.find((a) => a.startsWith("--range="))?.slice(8) ?? "10y";
const tickers = args.filter((a) => !a.startsWith("--")).map((t) => t.toUpperCase());
const list = tickers.length ? tickers : DEFAULT;
const yahoo = new YahooProvider(new ProviderHttpClient({ timeoutMs: 20000, retryCount: 1 }));

const trades = [], failed = [];
for (const ticker of list) {
  try { trades.push(...simulateTrades(ticker, (await yahoo.getHistory(ticker, "1d", range)).data)); process.stderr.write(`${ticker} ✓ `); }
  catch (error) { failed.push(`${ticker}: ${error instanceof Error ? error.message : "failed"}`); }
}
process.stderr.write("\n");
const summary = summarizeStrategies(trades);
const dates = trades.map((t) => t.entryDate).sort();
const lines = [
  `ช่วงข้อมูล ${range} · ${list.length - failed.length}/${list.length} หุ้น · ไม้ที่ปิดแล้ว ${summary.reduce((s, x) => s + x.trades, 0)} ไม้ · เข้าซื้อ ${dates[0] ?? "-"} ถึง ${dates.at(-1) ?? "-"}`,
  "", "| วิธี | ไม้ | หุ้น | ชนะ | เฉลี่ย/ไม้ | มัธยฐาน | ผลเฉลี่ย (R) | ไม้ชนะเฉลี่ย | ไม้แพ้เฉลี่ย | โดนจุดตัด | แย่สุด | ถือเฉลี่ย |",
  "|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|",
  ...summary.map((s) => `| ${STRATEGIES[s.strategy]} | ${s.trades} | ${s.stocks} | ${s.winRatePct}% | ${s.avgReturnPct}% | ${s.medianReturnPct}% | ${s.avgR}R | +${s.avgWinR}R | ${s.avgLossR}R | ${s.stopPct}% | ${s.worstPct}% | ${s.avgWeeks} สัปดาห์ |`),
  "", "R = กำไรหรือขาดทุนเทียบกับเงินที่ยอมเสียตอนซื้อ (ราคาซื้อ − จุดตัด) · ผลเฉลี่ย (R) มากกว่า 0 แปลว่าในอดีตวิธีนั้นทำกำไรเฉลี่ยต่อไม้",
  failed.length ? `\nดึงไม่ได้: ${failed.join("; ")}` : "",
];
const report = lines.join("\n");
console.log(report);
if (out) { writeFileSync(out, report + "\n", "utf8"); console.log(`\nบันทึกที่ ${out}`); }
