import type { Catalyst } from "../types/news.ts";

/**
 * Rule-based headline screening for the buy-zone checklist. It reads headlines only,
 * so "no negative match" must never be read as "no negative news".
 */
export type NewsSignal =
  | "NEGATIVE_EVENT"
  | "NEGATIVE_PRICE_ACTION"
  | "NEGATIVE_COMMENTARY"
  | "POSITIVE_EVENT"
  | "POSITIVE_COMMENTARY"
  | "MIXED"
  | "SPLIT"
  | "UNASSESSED";

export type NewsRiskStatus =
  | "NEGATIVE_EVENT"
  | "NEGATIVE_PRESSURE"
  | "POSITIVE_EVENT"
  | "MIXED"
  | "NO_CLEAR_SIGNAL"
  | "NO_RECENT_NEWS"
  | "UNAVAILABLE";

export interface NewsRiskItem {
  headline: string; source: string; sourceUrl: string; publishedAt: string;
  signal: NewsSignal; direct: boolean; matched: string[]; note: string;
}
export interface NewsRiskSummary {
  status: NewsRiskStatus;
  windowDays: number;
  counts: Record<NewsSignal, number>;
  directCount: number;
  mentionCount: number;
  splitMentioned: boolean;
  items: NewsRiskItem[];
  summary: string;
}

const NEGATIVE_EVENT: [RegExp, string][] = [
  [/\b(public |stock |share |secondary |equity )?offering\b|\bdiluti\w*|\bshelf registration\b|\bat-the-market\b/, "เพิ่มทุน/Dilution"],
  [/\bbankrupt\w*|\bchapter 11\b|\bgoing concern\b|\bdefaults? on\b|\binsolven\w*/, "ความเสี่ยงล้มละลาย/ผิดนัดหนี้"],
  [/\bdelist\w*|\breverse split\b/, "ถูกถอดจากตลาด/Reverse split"],
  [/\b(sec|doj|ftc) (probe|investigation|charges?|subpoena)|\bsubpoena\w*|\bfraud\b|\brestat\w*/, "ถูกสอบสวน/แก้งบ"],
  [/\b(cuts?|lowers?|slashes?|withdraws?) (its |full-year |annual |fiscal )?(guidance|outlook|forecast)|\bguidance (cut|below)\b|\bweak (guidance|outlook)\b/, "ลดคาดการณ์"],
  [/\bmiss(es|ed)? (estimates|expectations|forecasts?)\b|\b(revenue|earnings|profit|sales) miss\b|\bmisses on\b/, "งบต่ำกว่าคาด"],
  [/\b(ceo|cfo|chief executive|chief financial officer) (resigns?|steps down|departs|exits|ousted|fired)\b/, "ผู้บริหารลาออก"],
  [/\brecall\w*|\bfda (rejects?|declines)\b|\bcomplete response letter\b|\b(trial|study) (fails?|failed|halted)\b/, "เรียกคืนสินค้า/ไม่อนุมัติ"],
  [/\bshort[- ]seller\b|\bshort report\b/, "รายงานของผู้ขายชอร์ต"],
];
const POSITIVE_EVENT: [RegExp, string][] = [
  [/\bbeats? (estimates|expectations|forecasts?)\b|\btops (estimates|expectations)\b/, "งบดีกว่าคาด"],
  [/\b(raises?|lifts?|boosts?|hikes?) (its |full-year |annual )?(guidance|outlook|forecast)\b/, "ปรับคาดการณ์ขึ้น"],
  [/\b(wins?|awarded|secures?|lands?) (a |an |\$[\d.]+\w* )?(multi-year |major )?(contract|deal|order)\b/, "ได้สัญญา/คำสั่งซื้อ"],
  [/\b(announces?|authorizes?|approves?) (a |an |new |\$[\d.]+\w* )*(share |stock )?(buyback|repurchase)\b/, "ประกาศซื้อหุ้นคืน"],
  [/\bfda (approves|approval|clears)\b|\breceives? fda (approval|clearance)\b/, "ได้รับอนุมัติ FDA"],
  [/\brecord (revenue|sales|quarter|earnings)\b/, "รายได้/กำไรสูงสุดเป็นประวัติการณ์"],
];
const NEGATIVE_PRICE: [RegExp, string][] = [
  [/\b(plunge[sd]?|plunging|tumble[sd]?|tumbling|sink(s|ing)?|sank|crash(es|ed|ing)?|slump(s|ed|ing)?|plummet(s|ed|ing)?|nosedive[sd]?|tank(s|ed|ing)?)\b/, "ราคาร่วงแรง"],
  [/\b(fall(s|ing)?|fell|drop(s|ped|ping)?|slide[sd]?|sliding|decline[sd]?|lose[sd]?|lost|shed(s|ding)?)\b.{0,25}\d+(\.\d+)?%/, "ราคาลดลงเป็นเปอร์เซ็นต์"],
  [/\bdown \d+(\.\d+)?%|\bselloff\b|\bsell-off\b|\bselling (deepens|accelerates)\b|\b52-week low\b|\bnew low\b|\bgives? back\b/, "แรงขาย/ทำจุดต่ำใหม่"],
];
const NEGATIVE_COMMENTARY: [RegExp, string][] = [
  [/\bfears?\b|\bworr(y|ies|ied)\b|\bconcerns?\b|\bjitter\w*/, "ความกังวลของตลาด"],
  [/\bwarn(s|ing|ings)?\b|\bheadwinds?\b|\bglut\b|\boversuppl\w*|\bbubble\b|\bovervalued\b/, "คำเตือน/แรงกดดันของอุตสาหกรรม"],
  [/\bdowngrade[sd]?\b|\bcuts? (price )?target\b|\bbearish\b|\bsell rating\b|\bunderperform\b/, "นักวิเคราะห์มองลบ"],
  [/\bclass action\b|\blawsuit\b|\binvestors who lost\b/, "ข่าวฟ้องร้อง (มักเป็นประกาศของสำนักงานกฎหมาย)"],
];
const POSITIVE_COMMENTARY: [RegExp, string][] = [
  [/\bupgrade[sd]?\b|\b(raises?|lifts?) (price )?target\b|\b\d+% upside\b|\bupside\b|\bbullish\b|\bbuy rating\b|\boutperform\b/, "นักวิเคราะห์มองบวก"],
  [/\b(jump(s|ed)?|surge[sd]?|soar(s|ed)?|rall(y|ies|ied)|rebound(s|ed)?|climb(s|ed)?|gain(s|ed)?)\b/, "ราคาปรับขึ้น"],
  [/\bcheap(est)?\b|\bundervalued\b|\bbargain\b|\bi'?d buy\b|\bbuy now\b|\bbetter buy\b/, "บทความชวนซื้อ (เป็นความเห็น)"],
];
const UNCERTAIN = /\b(may|might|could|reportedly|rumou?rs?|in talks|considering|expected to|plans to|seeks)\b|\?/;
const SPLIT = /\b\d+[- ]for[- ]\d+ (stock )?split\b|\bstock split\b|\bsplit[- ]adjusted\b/;

function matches(text: string, rules: [RegExp, string][]) {
  return rules.flatMap(([pattern, label]) => (pattern.test(text) ? [label] : []));
}

function companyKeyword(name: string | null) {
  const first = (name ?? "").replace(/[^A-Za-z0-9 ]/g, " ").trim().split(/\s+/)[0]?.toLowerCase() ?? "";
  return first.length >= 3 && !["the", "inc", "corp", "first", "american", "united"].includes(first) ? first : null;
}

export function classifyHeadline(headline: string, ticker: string, companyName: string | null): Omit<NewsRiskItem, "source" | "sourceUrl" | "publishedAt"> {
  const text = headline.toLowerCase().replace(/[’‘]/g, "'");
  const keyword = companyKeyword(companyName);
  const direct = new RegExp(`\\b${ticker.toLowerCase().replace(/[^a-z0-9]/g, "")}\\b`).test(text) || (keyword !== null && new RegExp(`\\b${keyword}`).test(text));
  return { headline, direct, ...headlineTone(headline) };
}

/** Tone of a headline without deciding whether it is about a particular company. */
export function headlineTone(headline: string): { signal: NewsSignal; matched: string[]; note: string } {
  const text = headline.toLowerCase().replace(/[’‘]/g, "'");
  const uncertain = UNCERTAIN.test(text);
  const negEvent = matches(text, NEGATIVE_EVENT), posEvent = matches(text, POSITIVE_EVENT);
  const negPrice = matches(text, NEGATIVE_PRICE), negComment = matches(text, NEGATIVE_COMMENTARY), posComment = matches(text, POSITIVE_COMMENTARY);
  const split = SPLIT.test(text) && !/\breverse split\b/.test(text);
  let signal: NewsSignal; let matched: string[]; let note: string;
  if (negEvent.length && !uncertain) { signal = "NEGATIVE_EVENT"; matched = negEvent; note = "พบเหตุการณ์เชิงลบสำคัญ — อ่านต้นฉบับก่อนตัดสินใจ"; }
  else if (posEvent.length && !uncertain && !negPrice.length) { signal = "POSITIVE_EVENT"; matched = posEvent; note = "พบเหตุการณ์เชิงบวก — ตรวจตัวเลขจริงในต้นฉบับ"; }
  else if ((negPrice.length || negComment.length || negEvent.length) && (posComment.length || posEvent.length)) { signal = "MIXED"; matched = [...negEvent, ...negPrice, ...negComment, ...posEvent, ...posComment]; note = "พาดหัวมีทั้งด้านลบและบวก — เป็นความเห็น/สรุปราคา ไม่ใช่เหตุการณ์ยืนยัน"; }
  else if (negPrice.length) { signal = "NEGATIVE_PRICE_ACTION"; matched = negPrice; note = "รายงานราคาร่วง — บอกแรงขาย ไม่ได้บอกสาเหตุครบ"; }
  else if (negComment.length || negEvent.length) { signal = "NEGATIVE_COMMENTARY"; matched = [...negEvent, ...negComment]; note = uncertain ? "เป็นความเห็นหรือข่าวที่ยังไม่ยืนยัน" : "ความเห็นหรือบรรยากาศเชิงลบ"; }
  else if (posComment.length || posEvent.length) { signal = "POSITIVE_COMMENTARY"; matched = [...posEvent, ...posComment]; note = "ความเห็นเชิงบวก — ไม่ใช่เหตุการณ์ยืนยัน และอย่าใช้แทนการวิเคราะห์"; }
  else if (split) { signal = "SPLIT"; matched = ["การแตกหุ้น"]; note = "กล่าวถึงการแตกหุ้น — ราคาเดิมต้องปรับก่อนเทียบ"; }
  else { signal = "UNASSESSED"; matched = []; note = "กฎจับคำประเมินพาดหัวนี้ไม่ได้ — ต้องอ่านเอง"; }
  return { signal, matched, note };
}

/**
 * Confirmed events outweigh price reports, which outweigh opinion. "Buy now / cheapest"
 * articles count half, so a stream of promotional pieces cannot cancel out a real crash.
 */
export const NEWS_WEIGHTS = { POSITIVE_EVENT: 3, NEGATIVE_PRICE_ACTION: 2, NEGATIVE_COMMENTARY: 1, POSITIVE_COMMENTARY: 1, PROMOTIONAL: 0.5 } as const;
const PROMOTIONAL_LABEL = "บทความชวนซื้อ (เป็นความเห็น)";
export function weighNews(items: Pick<NewsRiskItem, "signal" | "matched">[]) {
  let negativeWeight = 0, positiveWeight = 0;
  for (const item of items) {
    if (item.signal === "NEGATIVE_PRICE_ACTION") negativeWeight += NEWS_WEIGHTS.NEGATIVE_PRICE_ACTION;
    else if (item.signal === "NEGATIVE_COMMENTARY") negativeWeight += NEWS_WEIGHTS.NEGATIVE_COMMENTARY;
    else if (item.signal === "POSITIVE_EVENT") positiveWeight += NEWS_WEIGHTS.POSITIVE_EVENT;
    else if (item.signal === "POSITIVE_COMMENTARY") positiveWeight += item.matched.every((label) => label === PROMOTIONAL_LABEL) ? NEWS_WEIGHTS.PROMOTIONAL : NEWS_WEIGHTS.POSITIVE_COMMENTARY;
  }
  return { negativeWeight, positiveWeight };
}

const emptyCounts = (): Record<NewsSignal, number> => ({ NEGATIVE_EVENT: 0, NEGATIVE_PRICE_ACTION: 0, NEGATIVE_COMMENTARY: 0, POSITIVE_EVENT: 0, POSITIVE_COMMENTARY: 0, MIXED: 0, SPLIT: 0, UNASSESSED: 0 });
const PRIORITY: NewsSignal[] = ["NEGATIVE_EVENT", "POSITIVE_EVENT", "NEGATIVE_PRICE_ACTION", "NEGATIVE_COMMENTARY", "MIXED", "SPLIT", "POSITIVE_COMMENTARY", "UNASSESSED"];

export function assessNewsRisk(input: { items: Catalyst[] | null; usable: boolean; ticker: string; companyName: string | null; now: Date; windowDays?: number }): NewsRiskSummary {
  const windowDays = input.windowDays ?? 7;
  const counts = emptyCounts();
  const base = { windowDays, counts, directCount: 0, mentionCount: 0, splitMentioned: false, items: [] as NewsRiskItem[] };
  if (!input.usable || !input.items) return { ...base, status: "UNAVAILABLE", summary: "ดึงข่าวสดไม่ได้หรือเป็นข้อมูลเก่า/จำลอง — ต้องตรวจข่าวเองก่อนทุกครั้ง" };
  const ticker = input.ticker.toUpperCase();
  const nowMs = input.now.getTime();
  const seen = new Set<string>();
  const items = input.items.flatMap((item): NewsRiskItem[] => {
    const age = nowMs - Date.parse(item.publishedAt);
    if (!Number.isFinite(age) || age < 0 || age > windowDays * 86_400_000) return [];
    if (!item.tickers.some((symbol) => symbol.toUpperCase() === ticker)) return [];
    const key = item.headline.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (seen.has(key)) return [];
    seen.add(key);
    return [{ ...classifyHeadline(item.headline, ticker, input.companyName), source: item.source, sourceUrl: item.sourceUrl, publishedAt: item.publishedAt }];
  });
  for (const item of items) if (item.direct) counts[item.signal]++;
  const direct = items.filter((item) => item.direct);
  const splitMentioned = items.some((item) => SPLIT.test(item.headline.toLowerCase()));
  items.sort((a, b) => Number(b.direct) - Number(a.direct) || PRIORITY.indexOf(a.signal) - PRIORITY.indexOf(b.signal) || b.publishedAt.localeCompare(a.publishedAt));
  const result = { ...base, directCount: direct.length, mentionCount: items.length - direct.length, splitMentioned, items: items.slice(0, 8) };
  if (!items.length) return { ...result, status: "NO_RECENT_NEWS", summary: `ไม่พบข่าวที่ระบุหุ้นนี้ใน ${windowDays} วัน (จากแหล่งข่าวฟรีที่ครอบคลุมไม่ครบ)` };
  const negative = counts.NEGATIVE_PRICE_ACTION + counts.NEGATIVE_COMMENTARY;
  const positive = counts.POSITIVE_COMMENTARY + counts.POSITIVE_EVENT;
  const { negativeWeight, positiveWeight } = weighNews(direct);
  const tally = `ข่าวลบ ${negative} · บวก ${positive} · ผสม ${counts.MIXED} · น้ำหนักลบ ${negativeWeight} ต่อบวก ${positiveWeight}`;
  if (counts.NEGATIVE_EVENT) return { ...result, status: "NEGATIVE_EVENT", summary: `พบเหตุการณ์เชิงลบสำคัญ ${counts.NEGATIVE_EVENT} ข่าว — งดวางแผนซื้อจนกว่าจะอ่านและเข้าใจผลกระทบ` };
  if (negativeWeight > positiveWeight) return { ...result, status: "NEGATIVE_PRESSURE", summary: `ข่าวที่พูดถึงหุ้นนี้โดยตรงเอียงลบ (${tally}) — บรรยากาศยังมีแรงขาย` };
  if (counts.POSITIVE_EVENT && !negative) return { ...result, status: "POSITIVE_EVENT", summary: `พบเหตุการณ์เชิงบวก ${counts.POSITIVE_EVENT} ข่าว และไม่พบข่าวลบโดยตรง — ยังต้องตรวจตัวเลขในต้นฉบับ` };
  if (negative || positive || counts.MIXED) return { ...result, status: "MIXED", summary: `ข่าวผสม (${tally}) — ส่วนใหญ่เป็นความเห็น ไม่ใช่เหตุการณ์ยืนยัน` };
  return { ...result, status: "NO_CLEAR_SIGNAL", summary: "กฎจับคำประเมินข่าวชุดนี้ไม่ได้ — ไม่ได้แปลว่าไม่มีข่าวลบ ต้องอ่านเอง" };
}
