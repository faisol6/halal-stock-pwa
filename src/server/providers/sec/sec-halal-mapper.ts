import type {
  BusinessActivityInput,
  FinancialScreenInput,
  HalalScreenInput,
  SecHalalFinancials,
} from "../../../types/halal.ts";
import { HALAL_LIMITS, HALAL_STANDARD_LABEL } from "../../../lib/halal-thresholds.ts";
import { screenBusiness } from "../../../lib/halal-business.ts";
import {
  selectIncome,
  selectInterestBearing,
  selectLatestAnnualOrQuarterFact,
  selectSharesOutstanding,
  selectTotalDebt,
  type SelectedSecFact,
} from "./sec-fact-selector.ts";
import type { SecCompany } from "./sec-provider.ts";

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | null =>
  typeof value === "object" && value !== null
    ? (value as UnknownRecord)
    : null;

const roundRatio = (numerator: number, denominator: number) =>
  Number(((numerator / denominator) * 100).toFixed(2));

function filingSource(company: SecCompany, fact: SelectedSecFact) {
  const cik = String(Number(company.cik));
  const accession = fact.accession.replaceAll("-", "");
  return `SEC EDGAR ${fact.form} filed ${fact.filed} · https://www.sec.gov/Archives/edgar/data/${cik}/${accession}/`;
}

function periodFor(fact: SelectedSecFact | null) {
  if (!fact) return "Reporting period unavailable";
  const label = [fact.fiscalPeriod, fact.fiscalYear].filter(Boolean).join(" ");
  return `${label || fact.form} · ${fact.end}`;
}

function businessActivity(
  submissions: unknown,
): BusinessActivityInput {
  const root = asRecord(submissions);
  const description =
    typeof root?.sicDescription === "string" ? root.sicDescription.trim() : "";
  const sic = typeof root?.sic === "string" ? root.sic : "unknown";
  const screen = description ? screenBusiness(sic, description) : null;
  return {
    status: screen?.status ?? "REVIEW_REQUIRED",
    summary: screen ? `${description}; ${screen.reason}` : "ไม่มีรหัสอุตสาหกรรมจาก SEC ต้องตรวจลักษณะธุรกิจเอง",
    source: `SEC submissions SIC ${sic}${description ? ` — ${description}` : ""}`,
    period: "Current SEC company profile",
  };
}

function incomeTest(financials: SecHalalFinancials, base: Omit<FinancialScreenInput, "value" | "threshold">): FinancialScreenInput {
  const limit = HALAL_LIMITS.impermissibleIncomePct;
  const metric = { ...base, threshold: limit };
  const { revenue, interestIncome, incomeDays } = financials;
  if (!revenue || revenue.value <= 0) return { ...metric, value: null, status: "REVIEW_REQUIRED", note: "ไม่พบรายได้รวมของงวดนี้ใน SEC" };
  if (!interestIncome) return { ...metric, value: null, status: "REVIEW_REQUIRED", note: "บริษัทไม่ได้รายงานรายได้ดอกเบี้ยแยกใน SEC — ต้องเปิดหมายเหตุประกอบงบหรือใช้ผู้ให้บริการคัดกรอง" };
  const value = roundRatio(interestIncome.value, revenue.value + interestIncome.value);
  return {
    ...metric,
    value,
    status: value <= limit ? "PASS" : "FAIL",
    note: `รายได้ดอกเบี้ยที่รายงาน ${value.toFixed(2)}% ของรายได้รวม (งวด ${incomeDays ?? "?"} วัน) · นับเฉพาะดอกเบี้ย ยังไม่รวมรายได้ต้องห้ามอื่นที่อาจปนในยอดขาย — ต้องตรวจเอง`,
  };
}

/**
 * Map SEC facts into the screen. The debt and interest-bearing ratios need today's market value,
 * so they stay empty here and are filled by applyMarketCap with current prices.
 */
export function mapSecFactsToHalalInput(
  symbol: string,
  company: SecCompany,
  submissions: unknown,
  facts: unknown,
): HalalScreenInput {
  const assets = selectLatestAnnualOrQuarterFact(facts, ["Assets"]);
  const end = assets?.end;
  const period = periodFor(assets);
  const source = assets ? filingSource(company, assets) : "SEC EDGAR fact unavailable";
  const receivables = end
    ? selectLatestAnnualOrQuarterFact(
        facts,
        ["AccountsReceivableNetCurrent", "AccountsNotesAndLoansReceivableNetCurrent"],
        end,
      )
    : null;
  const interestBearing = end ? selectInterestBearing(facts, end) : { upper: null, lower: null };
  const income = end ? selectIncome(facts, end) : { revenue: null, interestIncome: null, days: null };
  const financials: SecHalalFinancials = {
    end: end ?? "",
    period,
    source,
    debt: end ? selectTotalDebt(facts, end) : null,
    interestBearingUpper: interestBearing.upper,
    interestBearingLower: interestBearing.lower,
    interestIncome: income.interestIncome,
    revenue: income.revenue,
    incomeDays: income.days,
    sharesOutstanding: selectSharesOutstanding(facts),
  };
  const pending = (threshold: number): FinancialScreenInput => ({ value: null, threshold, unit: "PERCENT", period, source, status: "REVIEW_REQUIRED", note: "ยังไม่ได้คำนวณเทียบมูลค่าตลาด" });

  return {
    ticker: symbol.toUpperCase(),
    standard: HALAL_STANDARD_LABEL,
    businessActivity: businessActivity(submissions),
    debt: pending(HALAL_LIMITS.debtPctOfMarketCap),
    interestBearingSecurities: pending(HALAL_LIMITS.interestBearingPctOfMarketCap),
    impermissibleIncome: incomeTest(financials, { unit: "PERCENT", period, source }),
    receivablesToAssets: {
      value: receivables && assets && assets.value > 0 ? roundRatio(receivables.value, assets.value) : null,
      threshold: 49,
      unit: "PERCENT",
      period,
      source,
    },
    ...(end ? { financials } : {}),
  };
}
