type UnknownRecord = Record<string, unknown>;

export interface SelectedSecFact {
  concept: string;
  value: number;
  unit: "USD";
  end: string;
  filed: string;
  form: string;
  accession: string;
  fiscalYear: number | null;
  fiscalPeriod: string | null;
}

export interface SelectedSecValue {
  value: number;
  concepts: string[];
  end: string;
  filed: string;
  form: string;
  accession: string;
}

export interface SecFinancialSnapshot {
  end: string;
  assets: SelectedSecValue;
  debt: SelectedSecValue;
  interestBearingSecurities: SelectedSecValue;
  receivables: SelectedSecValue;
}

const asRecord = (value: unknown): UnknownRecord | null =>
  typeof value === "object" && value !== null
    ? (value as UnknownRecord)
    : null;

const isEligibleForm = (value: unknown): value is string =>
  typeof value === "string" && /^10-(?:Q|K)(?:\/A)?$/.test(value);

function entriesForConcept(payload: unknown, concept: string) {
  const root = asRecord(payload);
  const facts = asRecord(root?.facts);
  const usGaap = asRecord(facts?.["us-gaap"]);
  const definition = asRecord(usGaap?.[concept]);
  const units = asRecord(definition?.units);
  if (!Array.isArray(units?.USD)) return [];
  return units.USD.flatMap((candidate): SelectedSecFact[] => {
    const value = asRecord(candidate);
    if (
      !value ||
      typeof value.end !== "string" ||
      typeof value.filed !== "string" ||
      typeof value.accn !== "string" ||
      typeof value.val !== "number" ||
      !Number.isFinite(value.val) ||
      value.val < 0 ||
      !isEligibleForm(value.form)
    ) {
      return [];
    }
    return [
      {
        concept,
        value: value.val,
        unit: "USD",
        end: value.end,
        filed: value.filed,
        form: value.form,
        accession: value.accn,
        fiscalYear:
          typeof value.fy === "number" && Number.isFinite(value.fy)
            ? value.fy
            : null,
        fiscalPeriod: typeof value.fp === "string" ? value.fp : null,
      },
    ];
  });
}

export function selectLatestAnnualOrQuarterFact(
  payload: unknown,
  concepts: readonly string[],
  requiredEnd?: string,
): SelectedSecFact | null {
  for (const concept of concepts) {
    const entries = entriesForConcept(payload, concept)
      .filter((entry) => requiredEnd === undefined || entry.end === requiredEnd)
      // Latest period first: one filing also repeats the prior period as a comparative,
      // so sorting by filing date alone can pick last year's balance sheet.
      .sort(
        (left, right) =>
          right.end.localeCompare(left.end) ||
          right.filed.localeCompare(left.filed) ||
          right.accession.localeCompare(left.accession),
      );
    if (entries[0]) return entries[0];
  }
  return null;
}

function toValue(fact: SelectedSecFact): SelectedSecValue {
  return {
    value: fact.value,
    concepts: [fact.concept],
    end: fact.end,
    filed: fact.filed,
    form: fact.form,
    accession: fact.accession,
  };
}

function sumRequiredGroup(
  payload: unknown,
  concepts: readonly string[],
  end: string,
): SelectedSecValue | null {
  const facts = concepts.map((concept) =>
    selectLatestAnnualOrQuarterFact(payload, [concept], end),
  );
  if (facts.some((fact) => fact === null)) return null;
  const present = facts as SelectedSecFact[];
  const newest = [...present].sort((left, right) =>
    right.filed.localeCompare(left.filed),
  )[0]!;
  return {
    value: present.reduce((total, fact) => total + fact.value, 0),
    concepts: [...concepts],
    end,
    filed: newest.filed,
    form: newest.form,
    accession: newest.accession,
  };
}

function selectDebt(payload: unknown, end: string) {
  const groups = [
    [
      "LongTermDebtAndFinanceLeaseObligationsCurrent",
      "LongTermDebtAndFinanceLeaseObligationsNoncurrent",
    ],
    ["LongTermDebtCurrent", "LongTermDebtNoncurrent"],
  ] as const;
  for (const group of groups) {
    const selected = sumRequiredGroup(payload, group, end);
    if (selected) return selected;
  }
  const fallback = selectLatestAnnualOrQuarterFact(
    payload,
    ["LongTermDebtAndFinanceLeaseObligations", "LongTermDebt"],
    end,
  );
  return fallback ? toValue(fallback) : null;
}

export function selectSecFinancialSnapshot(
  payload: unknown,
): SecFinancialSnapshot | null {
  const assetsFact = selectLatestAnnualOrQuarterFact(payload, ["Assets"]);
  if (!assetsFact || assetsFact.value <= 0) return null;
  const end = assetsFact.end;
  const debt = selectDebt(payload, end);
  const securitiesFact = selectLatestAnnualOrQuarterFact(
    payload,
    ["ShortTermInvestments", "MarketableSecuritiesCurrent"],
    end,
  );
  const receivablesFact = selectLatestAnnualOrQuarterFact(
    payload,
    ["AccountsReceivableNetCurrent", "AccountsNotesAndLoansReceivableNetCurrent"],
    end,
  );
  if (!debt || !securitiesFact || !receivablesFact) return null;
  return {
    end,
    assets: toValue(assetsFact),
    debt,
    interestBearingSecurities: toValue(securitiesFact),
    receivables: toValue(receivablesFact),
  };
}

export function selectDebtAtPeriod(payload: unknown, end: string) {
  return selectDebt(payload, end);
}

const at = (payload: unknown, concept: string, end: string) => selectLatestAnnualOrQuarterFact(payload, [concept], end);
type Amount = { value: number; concepts: string[] };
const add = (...facts: (SelectedSecFact | null)[]): Amount | null => {
  const present = facts.filter((fact): fact is SelectedSecFact => fact !== null);
  return present.length ? { value: present.reduce((sum, fact) => sum + fact.value, 0), concepts: present.map((fact) => fact.concept) } : null;
};
const largest = (...amounts: (Amount | null)[]): Amount | null =>
  amounts.reduce<Amount | null>((best, item) => (item && (!best || item.value > best.value) ? item : best), null);
const sumOf = (...amounts: (Amount | null)[]): Amount | null => {
  const present = amounts.filter((item): item is Amount => item !== null);
  return present.length ? { value: present.reduce((sum, item) => sum + item.value, 0), concepts: present.flatMap((item) => item.concepts) } : null;
};

/**
 * Borrowings for the debt test. SEC tags overlap (DebtCurrent may contain the current part of
 * long-term debt), so alternative totals are built separately and the largest one is used.
 */
export function selectTotalDebt(payload: unknown, end: string): Amount | null {
  const one = (concept: string) => at(payload, concept, end);
  const long = selectDebt(payload, end);
  const longAmount: Amount | null = long ? { value: long.value, concepts: long.concepts } : null;
  const shortTerm = one("ShortTermBorrowings") ?? one("CommercialPaper");
  const noncurrent = one("LongTermDebtAndFinanceLeaseObligationsNoncurrent") ?? one("LongTermDebtNoncurrent");
  const finance = add(one("LongTermDebtAndFinanceLeaseObligations"));
  return largest(
    sumOf(longAmount, add(shortTerm)),
    // DebtCurrent only counts on top of the non-current part, never on top of the long-term total.
    noncurrent ? add(one("DebtCurrent"), noncurrent) : null,
    finance ? sumOf(finance, add(one("DebtCurrent"))) : null,
    longAmount ? null : add(one("DebtCurrent")),
    longAmount || noncurrent ? null : add(one("ConvertibleDebtNoncurrent") ?? one("ConvertibleLongTermNotesPayable"), shortTerm),
  );
}

export function selectInterestBearing(payload: unknown, end: string) {
  const one = (concept: string) => at(payload, concept, end);
  const cash = one("CashAndCashEquivalentsAtCarryingValue") ?? one("CashCashEquivalentsRestrictedCashAndRestrictedCashEquivalents");
  const current = largest(add(one("ShortTermInvestments")), add(one("MarketableSecuritiesCurrent")), add(one("AvailableForSaleSecuritiesDebtSecuritiesCurrent")));
  const noncurrent = largest(add(one("MarketableSecuritiesNoncurrent")), add(one("LongTermInvestments")), add(one("AvailableForSaleSecuritiesDebtSecuritiesNoncurrent")));
  const combined = add(one("CashCashEquivalentsAndShortTermInvestments"));
  const upper = cash ? sumOf(largest(sumOf(add(cash), current), combined), noncurrent) : combined ? sumOf(combined, noncurrent) : null;
  const lower = sumOf(add(one("AvailableForSaleSecuritiesDebtSecuritiesCurrent")), add(one("AvailableForSaleSecuritiesDebtSecuritiesNoncurrent")));
  return { upper, lower };
}

/** Interest income and revenue over the same period ending at `end` (longest period reported). */
export function selectIncome(payload: unknown, end: string): { revenue: Amount | null; interestIncome: Amount | null; days: number | null } {
  const durations = (concept: string) => {
    const root = asRecord(asRecord(asRecord(asRecord(payload)?.facts)?.["us-gaap"])?.[concept]);
    const list = asRecord(root?.units)?.USD;
    if (!Array.isArray(list)) return [];
    return list.flatMap((candidate) => {
      const fact = asRecord(candidate);
      return fact && fact.end === end && typeof fact.start === "string" && typeof fact.filed === "string" && typeof fact.val === "number" && Number.isFinite(fact.val) && fact.val >= 0 && isEligibleForm(fact.form)
        ? [{ concept, start: fact.start, filed: fact.filed, value: fact.val }]
        : [];
    }).sort((a, b) => a.start.localeCompare(b.start) || b.filed.localeCompare(a.filed));
  };
  const revenues = ["Revenues", "RevenueFromContractWithCustomerExcludingAssessedTax", "SalesRevenueNet"].flatMap(durations);
  if (!revenues.length) return { revenue: null, interestIncome: null, days: null };
  // The earliest start is the longest period (year to date or the full year).
  const start = revenues.map((fact) => fact.start).sort()[0];
  const revenue = largest(...revenues.filter((fact) => fact.start === start).map((fact) => ({ value: fact.value, concepts: [fact.concept] })));
  const interest = largest(...["InvestmentIncomeInterest", "InterestIncomeOther", "InvestmentIncomeInterestAndDividend", "InterestAndDividendIncomeOperating", "InvestmentIncomeInterestAndOtherIncome", "InterestAndOtherIncome"]
    .map((concept) => durations(concept).find((fact) => fact.start === start))
    .map((fact) => (fact ? { value: fact.value, concepts: [fact.concept] } : null)));
  return { revenue, interestIncome: interest, days: Math.round((Date.parse(end) - Date.parse(start)) / 86_400_000) };
}

/**
 * Latest cover-page share count (dei), the basis for market value. Companies with several share
 * classes often omit it; the diluted weighted-average count is then used and marked approximate.
 */
export function selectSharesOutstanding(payload: unknown): { value: number; asOf: string; approximate?: boolean } | null {
  const latest = (taxonomy: string, concept: string) => {
    const list = asRecord(asRecord(asRecord(asRecord(asRecord(payload)?.facts)?.[taxonomy])?.[concept])?.units)?.shares;
    if (!Array.isArray(list)) return null;
    const facts = list.flatMap((candidate) => {
      const fact = asRecord(candidate);
      return fact && typeof fact.end === "string" && typeof fact.val === "number" && fact.val > 0 && typeof fact.filed === "string" && isEligibleForm(fact.form) ? [{ value: fact.val, asOf: fact.end, filed: fact.filed }] : [];
    }).sort((a, b) => b.asOf.localeCompare(a.asOf) || b.filed.localeCompare(a.filed));
    return facts[0] ? { value: facts[0].value, asOf: facts[0].asOf } : null;
  };
  const cover = latest("dei", "EntityCommonStockSharesOutstanding");
  if (cover) return cover;
  const diluted = latest("us-gaap", "WeightedAverageNumberOfDilutedSharesOutstanding");
  return diluted ? { ...diluted, approximate: true } : null;
}
