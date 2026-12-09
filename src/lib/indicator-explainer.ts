import type { TechnicalSnapshot } from "./indicators.ts";

/**
 * The indicator numbers under the chart, said in plain Thai. Each card says what was measured,
 * on which chart, and what it usually means — never "buy" or "sell".
 */
export type IndicatorTone = "good" | "warn" | "bad" | "neutral";
export interface IndicatorCard { key: string; title: string; value: string; meaning: string; tone: IndicatorTone }

const money = (value: number) => `$${value.toFixed(value < 1 ? 4 : 2)}`;
const ready = (value: TechnicalSnapshot[keyof TechnicalSnapshot]) => (value.status === "ready" && "value" in value ? value.value : null);

export function explainIndicators(snapshot: TechnicalSnapshot, price: number): IndicatorCard[] {
  const cards: IndicatorCard[] = [];
  const emas = [ready(snapshot.ema9), ready(snapshot.ema20), ready(snapshot.ema50)];
  if (emas.every((value) => value !== null) && Number.isFinite(price)) {
    const above = emas.filter((value) => price > value!).length;
    const stacked = emas[0]! > emas[1]! && emas[1]! > emas[2]!;
    const falling = emas[0]! < emas[1]! && emas[1]! < emas[2]!;
    cards.push({ key: "ema", title: "ราคาเทียบเส้นเฉลี่ย", value: `อยู่เหนือ ${above} จาก 3 เส้น`, tone: above === 3 && stacked ? "good" : above === 0 && falling ? "bad" : "warn",
      meaning: above === 3 && stacked ? "ราคาอยู่เหนือค่าเฉลี่ยทั้งระยะสั้น กลาง และยาวของกราฟนี้ และเส้นเรียงตัวขึ้น — ระยะสั้นแข็งแรง"
        : above === 0 && falling ? "ราคาอยู่ใต้ค่าเฉลี่ยทุกเส้นและเส้นเรียงตัวลง — ระยะสั้นอ่อนแอ"
          : "ราคากับเส้นเฉลี่ยยังไม่ไปทางเดียวกัน — ทิศทางระยะสั้นยังไม่ชัด" });
  }
  const rsi = ready(snapshot.rsi);
  if (rsi !== null) cards.push({ key: "rsi", title: "แรงซื้อเทียบแรงขาย (RSI)", value: `${rsi.toFixed(0)} จาก 100`,
    tone: rsi > 70 ? "warn" : rsi >= 50 ? "good" : rsi < 30 ? "warn" : "bad",
    meaning: rsi > 70 ? "ซื้อกันร้อนแรงมาก (เกิน 70) — ราคามักพักตัวหรือย่อลงได้ง่าย ไม่ควรไล่ราคา"
      : rsi >= 50 ? "แรงซื้อมากกว่าแรงขายเล็กน้อยถึงปานกลาง — ยังไม่ร้อนแรงเกินไป"
        : rsi < 30 ? "ถูกขายหนักมาก (ต่ำกว่า 30) — อาจเด้งระยะสั้น แต่ในขาลงมักเด้งแล้วลงต่อ"
          : "แรงขายมากกว่าแรงซื้อ — ระยะสั้นยังอ่อน" });
  if (snapshot.macd.status === "ready") {
    const up = snapshot.macd.histogram >= 0;
    cards.push({ key: "macd", title: "แรงส่งของราคา (MACD)", value: up ? "แรงส่งขาขึ้น" : "แรงส่งขาลง", tone: up ? "good" : "bad",
      meaning: up ? "ราคาช่วงหลังวิ่งเร็วกว่าช่วงก่อนหน้า — แรงส่งเอียงไปทางขึ้น" : "ราคาช่วงหลังอ่อนกว่าช่วงก่อนหน้า — แรงส่งเอียงไปทางลง" });
  }
  const vwap = ready(snapshot.vwap);
  if (vwap !== null && Number.isFinite(price)) {
    const gap = (price / vwap - 1) * 100;
    cards.push({ key: "vwap", title: "ราคาเทียบต้นทุนเฉลี่ยของคนที่ซื้อในกราฟนี้ (VWAP)", value: `${money(vwap)} · ราคาตอนนี้${gap >= 0 ? "สูงกว่า" : "ต่ำกว่า"} ${Math.abs(gap).toFixed(1)}%`, tone: gap >= 0 ? "good" : "bad",
      meaning: gap >= 0 ? "คนที่ซื้อในช่วงนี้โดยเฉลี่ยยังมีกำไร — แรงขายเพื่อหนีขาดทุนมีน้อย" : "คนที่ซื้อในช่วงนี้โดยเฉลี่ยยังขาดทุน — เวลาราคาเด้งขึ้นไปใกล้ระดับนี้ มักมีคนขายคืนทุน" });
  }
  const atr = ready(snapshot.atr), low = ready(snapshot.support), high = ready(snapshot.resistance);
  if (atr !== null && Number.isFinite(price) && price > 0) cards.push({ key: "atr", title: "ราคาแกว่งเฉลี่ยต่อ 1 แท่ง (ATR)", value: `${money(atr)} (${(atr / price * 100).toFixed(1)}% ของราคา)`, tone: atr / price > 0.05 ? "warn" : "neutral",
    meaning: "วัดจากแท่งของกราฟที่เลือก (ไม่ใช่ต่อวันเสมอไป) — ตัวเลขในแผงโซนรับใช้ค่าต่อวัน จึงไม่เท่ากัน" });
  if (low !== null && high !== null) cards.push({ key: "range", title: "กรอบราคา 20 แท่งล่าสุด", value: `${money(low)} – ${money(high)}`, tone: "neutral",
    meaning: "จุดต่ำสุดและสูงสุดในช่วงสั้น ๆ ของกราฟนี้ — ไม่ใช่โซนรับหลัก ให้ใช้โซนรับ 1–3 ในแผงด้านบนในการวางแผน" });
  return cards;
}
