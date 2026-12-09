import { MOCK_HALAL_INPUTS } from "../../data/mock-halal.ts";
import { screenHalalStatus } from "../../lib/halal.ts";
import type { StockSummary } from "../../types/market.ts";
import type { Catalyst } from "../../types/news.ts";
import { getCatalystCopy } from "../news/catalyst-model.ts";
import { rankOpportunities } from "./dashboard-model.ts";

export interface OpportunitySignal {
  ticker: string;
  name: string;
  price: number;
  changePercent: number;
  halalLabel: string;
  halalStatus: "PASS" | "FAIL" | "REVIEW_REQUIRED";
  setupLabel: string;
  catalystHeadline: string;
  disclaimer: string;
}

export function composeOpportunitySignals(
  stocks: StockSummary[],
  catalysts: Catalyst[],
): OpportunitySignal[] {
  return rankOpportunities(stocks).map((stock) => {
    if (stock.price === null || stock.changePercent === null || stock.volume === null) throw new Error("rankOpportunities returned an unenriched stock");
    const halalInput = MOCK_HALAL_INPUTS[stock.ticker];
    const halalStatus = halalInput
      ? screenHalalStatus(halalInput).status
      : "REVIEW_REQUIRED";
    const catalyst = catalysts.find((item) => item.tickers.includes(stock.ticker));

    return {
      ticker: stock.ticker,
      name: stock.name,
      price: stock.price,
      changePercent: stock.changePercent,
      halalLabel:
        halalStatus === "PASS"
          ? "Halal pre-screen: Pass"
          : halalStatus === "FAIL"
            ? "Halal pre-screen: Fail"
            : "Halal pre-screen: Review",
      halalStatus,
      setupLabel: `Vol ${new Intl.NumberFormat("en-US", {
        notation: "compact",
        maximumFractionDigits: 1,
      }).format(stock.volume)} · Move ${stock.changePercent >= 0 ? "+" : ""}${stock.changePercent.toFixed(2)}%`,
      catalystHeadline: catalyst
        ? getCatalystCopy(catalyst).headline
        : "ยังไม่มีข่าวจำลองล่าสุด / No recent mock catalyst",
      disclaimer: "Research signal — not investment advice",
    };
  });
}
