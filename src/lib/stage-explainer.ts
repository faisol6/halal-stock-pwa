import type { RawStage, StageResult } from "./stage-analysis.ts";

/**
 * Plain-language version of the stage result for people new to charts.
 * Every sentence still carries the real number it came from.
 */
export interface StageExplanation {
  headline: string;
  meaning: string;
  /** Position on the 1→4 cycle; 3.5 means "between 3 and 4". null when unclear. */
  cyclePosition: number | null;
  facts: { text: string; tone: "good" | "warn" | "bad" | "neutral" }[];
  watch: string[];
  weeks: { weekStart: string; label: string; tone: "good" | "warn" | "bad" | "neutral" }[];
}

const money = (value: number) => `$${value.toFixed(value < 1 ? 4 : 2)}`;
const abs = (value: number) => `${Math.abs(value).toFixed(1)}%`;

export const CYCLE_STEPS = [
  { stage: 1, name: "สร้างฐาน", hint: "หยุดลงแล้ว แกว่งออกข้าง" },
  { stage: 2, name: "ขาขึ้น", hint: "ช่วงที่วิธีนี้หาจังหวะซื้อ" },
  { stage: 3, name: "ทำยอด", hint: "เริ่มหมดแรงขึ้น" },
  { stage: 4, name: "ขาลง", hint: "มักลงต่อเป็นเดือน ๆ" },
] as const;

const WEEK_LABEL: Record<RawStage, { label: string; tone: StageExplanation["weeks"][number]["tone"] }> = {
  S1: { label: "สร้างฐาน", tone: "neutral" }, S2: { label: "ขาขึ้น", tone: "good" }, S3: { label: "ทำยอด", tone: "warn" }, S4: { label: "ขาลง", tone: "bad" },
  T12: { label: "เริ่มขึ้น", tone: "good" }, T34: { label: "เริ่มลง", tone: "bad" }, RANGE: { label: "ออกข้าง", tone: "neutral" }, CONFLICT: { label: "หลุดเส้นเฉลี่ย", tone: "warn" },
};

export function explainStage(stage: StageResult, relative: { weeks: number; stockReturnPct: number; benchmarkReturnPct: number } | null): StageExplanation | null {
  if (stage.status !== "ready") return null;
  const from = stage.transition?.from ?? null, to = stage.transition?.to ?? null;
  let headline: string, meaning: string, cyclePosition: number | null;
  switch (stage.label) {
    case "STAGE_1": headline = "หุ้นกำลังสร้างฐาน — หยุดลงแล้ว แต่ยังไม่เริ่มขึ้น"; meaning = "ยังไม่ต้องรีบ ฐานอาจใช้เวลาหลายเดือน วิธีนี้รอให้เริ่มขาขึ้นก่อน"; cyclePosition = 1; break;
    case "STAGE_2": headline = "หุ้นอยู่ในช่วงขาขึ้น"; meaning = "ช่วงที่วิธีนี้ถือว่าเหมาะกับการหาจังหวะซื้อที่สุด — แต่ยังต้องรอราคาย่อมาที่โซนรับและคุมความเสี่ยง"; cyclePosition = 2; break;
    case "STAGE_3": headline = "หุ้นเริ่มหมดแรงขึ้น — แกว่งอยู่แถวยอด"; meaning = "ความเสี่ยงที่จะกลายเป็นขาลงเพิ่มขึ้น ไม่ใช่จังหวะเริ่มซื้อใหม่"; cyclePosition = 3; break;
    case "STAGE_4": headline = "หุ้นอยู่ในช่วงขาลง"; meaning = "ช่วงนี้ราคามักลงต่อเป็นเดือน ๆ แม้จะดูถูกแล้ว — วิธีนี้ไม่ซื้อและไม่ถัวเฉลี่ย"; cyclePosition = 4; break;
    default:
      if (to === 4) { headline = from === 3 ? "หุ้นกำลังเปลี่ยนจากขาขึ้นเป็นขาลง" : "หุ้นกำลังเข้าสู่ขาลง (ยังไม่ยืนยัน)"; meaning = "สัญญาณเตือนแรงที่สุดของวิธีนี้ — ถ้าสัปดาห์ถัดไปยังเป็นแบบนี้ จะนับเป็นขาลงเต็มตัว"; cyclePosition = 3.5; }
      else if (to === 2) { headline = from === 1 ? "หุ้นกำลังเริ่มขาขึ้นจากฐาน (ยังไม่ยืนยัน)" : "หุ้นกำลังกลับเข้าขาขึ้น (ยังไม่ยืนยัน)"; meaning = "สัญญาณดีที่ต้องรอยืนยันอีกอย่างน้อย 1 สัปดาห์"; cyclePosition = from === 1 ? 1.5 : 2; }
      else { headline = "ทิศทางยังไม่ชัด — ราคากับเส้นเฉลี่ยไปคนละทาง"; meaning = "รอให้ภาพชัดก่อนตัดสินใจ"; cyclePosition = from; }
  }

  const facts: StageExplanation["facts"] = [];
  const below = stage.distanceFromMaPct < 0;
  facts.push({ tone: below ? "bad" : "good", text: `ราคาปิดสัปดาห์ล่าสุด ${money(stage.weeklyClose)} ${below ? "ต่ำกว่า" : "สูงกว่า"}ราคาเฉลี่ยช่วง 30 สัปดาห์ (~7 เดือน) ที่ ${money(stage.ma30)} อยู่ ${abs(stage.distanceFromMaPct)}` });
  const slope = stage.ma30SlopePct;
  facts.push({ tone: slope > 1 ? "good" : slope < -1 ? "bad" : "warn", text: `ราคาเฉลี่ยนี้${slope > 1 ? "กำลังสูงขึ้น" : slope < -1 ? "กำลังลดลง" : "แทบไม่ขยับ (หยุดขึ้น/หยุดลง)"} (${slope > 0 ? "+" : ""}${slope.toFixed(2)}% ใน 4 สัปดาห์)` });
  if (stage.fromHighPct <= -10) facts.push({ tone: stage.fromHighPct <= -30 ? "bad" : "warn", text: `ลงมาจากจุดสูงสุดในรอบปี (${money(stage.high52w)}) แล้ว ${abs(stage.fromHighPct)}${stage.fromHighPct <= -50 ? " — ร่วงแรง แต่ไม่ได้แปลว่าใกล้จุดต่ำสุด" : ""}` });
  else facts.push({ tone: "good", text: `ยังอยู่ใกล้จุดสูงสุดในรอบปี (${money(stage.high52w)}) ห่าง ${abs(stage.fromHighPct)}` });
  if (relative) {
    const gap = relative.stockReturnPct - relative.benchmarkReturnPct;
    facts.push({ tone: gap >= 0 ? "good" : gap <= -10 ? "bad" : "warn", text: `${relative.weeks} สัปดาห์ที่ผ่านมา หุ้นนี้ ${relative.stockReturnPct > 0 ? "+" : ""}${relative.stockReturnPct.toFixed(1)}% ขณะที่ตลาดรวม ${relative.benchmarkReturnPct > 0 ? "+" : ""}${relative.benchmarkReturnPct.toFixed(1)}% → ${gap >= 0 ? "แข็งแรงกว่าตลาด" : "อ่อนแอกว่าตลาด"}` });
  }

  const ma = money(stage.ma30), upper = money(stage.ma30 * 1.05), lower = money(stage.ma30 * 0.95);
  const watch = cyclePosition !== null && cyclePosition >= 3.5
    ? [`สัญญาณแรกที่จะดีขึ้น: ราคาเฉลี่ย 30 สัปดาห์ (ตอนนี้ ${ma}) หยุดลดลง`, `จากนั้นราคาปิดรายสัปดาห์ต้องกลับขึ้นมาเหนือ ${ma}`, "ก่อนถึงตอนนั้น ราคาที่ลดลงไม่ได้แปลว่า “ถูกแล้ว”"]
    : stage.label === "STAGE_2" || to === 2
      ? [`ยังเป็นขาขึ้นตราบที่ราคาปิดรายสัปดาห์อยู่เหนือ ${ma}`, `ถ้าปิดรายสัปดาห์ต่ำกว่า ${ma} = สัญญาณเตือนแรก`]
      : stage.label === "STAGE_3"
        ? [`ถ้าปิดรายสัปดาห์ต่ำกว่า ${lower} มักเปลี่ยนเป็นขาลง`, `ถ้าราคาเฉลี่ยกลับมาชี้ขึ้น และราคาปิดเหนือ ${ma} = กลับเป็นขาขึ้น`]
        : stage.label === "STAGE_1"
          ? [`สัญญาณเริ่มขาขึ้น: ปิดรายสัปดาห์เหนือ ${upper} และราคาเฉลี่ยเริ่มชี้ขึ้น`]
          : [`รอให้ราคากับราคาเฉลี่ย (${ma}) ไปทางเดียวกันอย่างน้อย 2 สัปดาห์`];

  return { headline, meaning, cyclePosition, facts, watch, weeks: stage.history.map((week) => ({ weekStart: week.weekStart, ...WEEK_LABEL[week.raw] })) };
}
