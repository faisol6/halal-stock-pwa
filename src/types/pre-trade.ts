export const PRE_TRADE_CHECKS = {
  readNews: "อ่านข่าวต้นฉบับของหุ้นนี้แล้ว ไม่ใช่แค่ดูป้ายของระบบ",
  checkedHalal: "ตรวจ Halal เองแล้ว (งบล่าสุด หรือผู้ให้บริการคัดกรองที่เชื่อถือได้)",
  checkedEarnings: "รู้วันประกาศงบครั้งถัดไป และยอมรับความเสี่ยงราคากระโดด",
  acceptLoss: "ยอมรับเงินที่อาจเสียถ้าชนจุดตัดขาดทุน รวมถึงกรณีราคาเปิดกระโดด",
  willUseStop: "จะตั้งจุดตัดขาดทุนจริงตามแผน และไม่ถัวเฉลี่ยถ้าหลุด",
} as const;
export type PreTradeCheckKey = keyof typeof PRE_TRADE_CHECKS;

/** What the user submits. Market facts are re-computed on the server at save time. */
export interface PreTradeDraft {
  symbol: string;
  mode: "day" | "swing";
  zoneIndex: number;
  capitalThb: number;
  usdThbRate: number;
  riskPercent: number;
  checks: Record<PreTradeCheckKey, boolean>;
  reason: string;
  wrongIf: string;
}

export interface PreTradeRecord extends PreTradeDraft {
  id: string;
  createdAt: string;
  snapshot: {
    evaluatedAt: string;
    zoneStatus: string;
    overall: string;
    zone: { low: number; high: number } | null;
    stage: string;
    news: string;
    earnings: string;
    halal: string;
    plan: { entry: number; stop: number; target: number | null; shares: number; lossAtStopThb: number; gapLossThb: number } | null;
    blockers: string[];
    cautions: string[];
  };
}
