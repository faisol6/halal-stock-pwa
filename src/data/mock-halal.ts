import type { HalalScreenInput } from "../types/halal.ts";

const period = "Q2 2026";
const source = "Mock SEC 10-Q facts";

function metric(value: number | null, threshold: number) {
  return { value, threshold, unit: "PERCENT" as const, period, source };
}

export const MOCK_HALAL_INPUTS: Record<string, HalalScreenInput> = {
  SNDK: {
    ticker: "SNDK",
    standard: "AAOIFI educational mock",
    businessActivity: {
      status: "PASS",
      summary: "Data storage products; no prohibited core activity identified in mock profile.",
      period,
      source: "Mock company profile",
    },
    debt: metric(18.4, 30),
    interestBearingSecurities: metric(12.1, 30),
    impermissibleIncome: metric(1.2, 5),
    receivablesToAssets: metric(22.7, 49),
  },
  CRDO: {
    ticker: "CRDO",
    standard: "AAOIFI educational mock",
    businessActivity: {
      status: "PASS",
      summary: "Semiconductor connectivity products pass the mock activity screen.",
      period,
      source: "Mock company profile",
    },
    debt: metric(4.8, 30),
    interestBearingSecurities: metric(20.2, 30),
    impermissibleIncome: metric(1.2, 5),
    receivablesToAssets: metric(17.9, 49),
  },
  NBIS: {
    ticker: "NBIS",
    standard: "AAOIFI educational mock",
    businessActivity: {
      status: "REVIEW_REQUIRED",
      summary: "Business mix requires manual review of newer AI infrastructure revenue.",
      period,
      source: "Mock company profile",
    },
    debt: metric(21.6, 30),
    interestBearingSecurities: metric(null, 30),
    impermissibleIncome: metric(1.2, 5),
    receivablesToAssets: metric(15.2, 49),
  },
  EOSE: {
    ticker: "EOSE",
    standard: "AAOIFI educational mock",
    businessActivity: {
      status: "PASS",
      summary: "Energy storage manufacturing passes the mock activity screen.",
      period,
      source: "Mock company profile",
    },
    debt: metric(41.3, 30),
    interestBearingSecurities: metric(8.2, 30),
    impermissibleIncome: metric(1.2, 5),
    receivablesToAssets: metric(12.8, 49),
  },
  META: {
    ticker: "META",
    standard: "AAOIFI educational mock",
    businessActivity: {
      status: "REVIEW_REQUIRED",
      summary: "Advertising and platform content mix requires qualified manual review.",
      period,
      source: "Mock company profile",
    },
    debt: metric(10.4, 30),
    interestBearingSecurities: metric(27.2, 30),
    impermissibleIncome: metric(1.2, 5),
    receivablesToAssets: metric(14.3, 49),
  },
};
