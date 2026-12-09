import type {
  CatalystCategory,
  CatalystImpact,
  CatalystSentiment,
} from "../types/news.ts";
import { headlineTone, type NewsSignal } from "./news-risk.ts";

export interface CatalystClassificationInput {
  headline: string;
  summary?: string;
}

export interface CatalystClassification {
  category: CatalystCategory;
  sentiment: CatalystSentiment;
  impact: CatalystImpact;
  hot: boolean;
  thaiSummaryLabel: "RULE-BASED THAI SUMMARY";
  thaiSummary: string;
}

const includesAny = (text: string, words: string[]) =>
  words.some((word) => text.includes(word));

function categoryFor(text: string): {
  category: CatalystCategory;
  matched: boolean;
} {
  if (includesAny(text, ["fda", "food and drug administration"])) {
    return { category: "FDA", matched: true };
  }
  if (includesAny(text, ["initial public offering", " ipo ", "ipo "])) {
    return { category: "IPO", matched: true };
  }
  if (includesAny(text, ["offering", "dilution", "dilutive", "shelf registration"])) {
    return { category: "OFFERING", matched: true };
  }
  if (includesAny(text, ["earnings", "quarterly results", "financial results"])) {
    return { category: "EARNINGS", matched: true };
  }
  if (includesAny(text, ["guidance", "outlook", "forecast"])) {
    return { category: "GUIDANCE", matched: true };
  }
  if (includesAny(text, ["contract", "backlog", "purchase order"])) {
    return { category: "CONTRACT", matched: true };
  }
  if (includesAny(text, ["partnership", "partner", "collaboration", "alliance"])) {
    return { category: "PARTNERSHIP", matched: true };
  }
  if (includesAny(text, ["product", "launch", "release", "platform"])) {
    return { category: "PRODUCT", matched: true };
  }
  return { category: "PRODUCT", matched: false };
}

function sentimentFor(text: string): CatalystSentiment {
  const positive = includesAny(text, [
    "beat",
    "raises",
    "raised",
    "wins",
    "awarded",
    "approves",
    "approved",
    "growth",
  ]);
  const negative = includesAny(text, [
    "offering",
    "dilution",
    "dilutive",
    "miss",
    "cuts",
    "cut guidance",
    "recall",
    "reject",
    "delay",
  ]);
  if (positive && negative) return "MIXED";
  if (negative) return "NEGATIVE";
  if (positive) return "POSITIVE";
  return "NEUTRAL";
}

function impactFor(category: CatalystCategory, matched: boolean): CatalystImpact {
  if (!matched) return "LOW";
  if (["OFFERING", "FDA", "EARNINGS", "GUIDANCE", "IPO"].includes(category)) {
    return "HIGH";
  }
  return "MEDIUM";
}

function thaiSummary(
  category: CatalystCategory,
  sentiment: CatalystSentiment,
  matched: boolean,
) {
  if (!matched) {
    return "ยังไม่พบเหตุการณ์หรือทิศทางที่ชัดเจนจากกฎคำสำคัญ ควรอ่านข่าวต้นฉบับก่อนประเมิน";
  }
  if (category === "OFFERING") {
    return "ข่าวเพิ่มทุนหรือเสนอขายหุ้นอาจทำให้เกิด Dilution และลดสัดส่วนของผู้ถือหุ้นเดิม จัดเป็นความเสี่ยงเชิงลบ";
  }
  const direction =
    sentiment === "POSITIVE"
      ? "กฎพบถ้อยคำเชิงบวก แต่ต้องตรวจตัวเลขและเงื่อนไขในข่าวต้นฉบับ"
      : sentiment === "NEGATIVE"
        ? "กฎพบถ้อยคำเชิงลบหรือความเสี่ยง ควรลดความมั่นใจของแผน Long"
        : sentiment === "MIXED"
          ? "กฎพบทั้งปัจจัยบวกและลบ จึงยังไม่มีทิศทางเดียวที่ชัดเจน"
          : "กฎระบุประเภทเหตุการณ์ได้ แต่ยังไม่พบทิศทางบวกหรือลบที่ชัดเจน";
  return `${category}: ${direction}`;
}

const TONE_SENTIMENT: Partial<Record<NewsSignal, CatalystSentiment>> = {
  NEGATIVE_EVENT: "NEGATIVE",
  NEGATIVE_PRICE_ACTION: "NEGATIVE",
  NEGATIVE_COMMENTARY: "NEGATIVE",
  POSITIVE_EVENT: "POSITIVE",
  POSITIVE_COMMENTARY: "POSITIVE",
  MIXED: "MIXED",
};

export function classifyCatalyst(
  input: CatalystClassificationInput,
): CatalystClassification {
  const text = `${input.headline} ${input.summary ?? ""}`.toLowerCase();
  const { category, matched } = categoryFor(` ${text} `);
  const keywordSentiment = sentimentFor(text);
  // Headline tone catches price-action and commentary wording ("plunges 12%", "fears")
  // that the event keywords above deliberately ignore.
  const tone = headlineTone(input.headline);
  const sentiment = keywordSentiment === "NEUTRAL" ? TONE_SENTIMENT[tone.signal] ?? "NEUTRAL" : keywordSentiment;
  const impact = impactFor(category, matched);
  const summary = !matched && TONE_SENTIMENT[tone.signal]
    ? `${tone.note} (${tone.matched.join(", ")}) · ยังไม่ระบุประเภทเหตุการณ์ได้ ควรอ่านข่าวต้นฉบับ`
    : thaiSummary(category, sentiment, matched);
  return {
    category,
    sentiment,
    impact,
    hot: impact === "HIGH",
    thaiSummaryLabel: "RULE-BASED THAI SUMMARY",
    thaiSummary: summary,
  };
}
