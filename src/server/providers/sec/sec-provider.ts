import { validateTicker } from "../../config.ts";
import type { LiveFilingsProvider } from "../../../services/live/contracts.ts";
import type { ProviderPayload } from "../../../types/data-source.ts";
import type { HalalScreenInput } from "../../../types/halal.ts";
import {
  ProviderConfigurationError,
  ProviderError,
} from "../errors.ts";
import type { ProviderHttpClient } from "../http-client.ts";
import { mapSecFactsToHalalInput } from "./sec-halal-mapper.ts";
import { normalizeSecUniverse } from "./sec-universe-normalizer.ts";
import type { UniverseSecurity } from "../../../types/universe.ts";
import { extractEarningsReports } from "../../../lib/earnings-calendar.ts";

export interface EarningsReports { ticker: string; cik: string; reports: string[] }

interface JsonClient {
  getJson<T>(url: URL, init?: RequestInit): Promise<T>;
}

export interface SecCompany {
  cik: string;
  ticker: string;
  name: string;
}

type UnknownRecord = Record<string, unknown>;

const asRecord = (value: unknown): UnknownRecord | null =>
  typeof value === "object" && value !== null
    ? (value as UnknownRecord)
    : null;

export class SecProvider implements LiveFilingsProvider {
  private readonly http: JsonClient;
  private readonly userAgent: string | null;
  protected readonly now: () => Date;

  constructor(
    http: Pick<ProviderHttpClient, "getJson">,
    userAgent: string | null,
    now: () => Date = () => new Date(),
  ) {
    this.http = http;
    this.userAgent = userAgent?.trim() || null;
    this.now = now;
  }

  async resolveCompany(symbol: string): Promise<SecCompany> {
    const ticker = validateTicker(symbol);
    const payload = await this.request<unknown>(
      new URL("https://www.sec.gov/files/company_tickers.json"),
    );
    const root = asRecord(payload);
    if (!root) throw this.invalid("SEC ticker index is invalid");
    for (const candidate of Object.values(root)) {
      const entry = asRecord(candidate);
      if (
        entry &&
        typeof entry.ticker === "string" &&
        entry.ticker.toUpperCase() === ticker &&
        typeof entry.cik_str === "number" &&
        Number.isInteger(entry.cik_str) &&
        typeof entry.title === "string"
      ) {
        return {
          cik: String(entry.cik_str).padStart(10, "0"),
          ticker,
          name: entry.title,
        };
      }
    }
    throw this.invalid(`SEC company not found for ${ticker}`);
  }

  getSubmissions(cik: string): Promise<unknown> {
    return this.request(
      new URL(`https://data.sec.gov/submissions/CIK${this.normalizeCik(cik)}.json`),
    );
  }

  getCompanyFacts(cik: string): Promise<unknown> {
    return this.request(
      new URL(
        `https://data.sec.gov/api/xbrl/companyfacts/CIK${this.normalizeCik(cik)}.json`,
      ),
    );
  }

  async getHalalInput(
    symbol: string,
  ): Promise<ProviderPayload<HalalScreenInput>> {
    const company = await this.resolveCompany(symbol);
    const [submissions, facts] = await Promise.all([
      this.getSubmissions(company.cik),
      this.getCompanyFacts(company.cik),
    ]);
    return {
      data: mapSecFactsToHalalInput(
        company.ticker,
        company,
        submissions,
        facts,
      ),
      provider: "SEC EDGAR",
      sourceLabel: "SEC EDGAR company facts (official)",
      marketTime: null,
      fetchedAt: this.now().toISOString(),
      isDelayed: false,
      warning:
        "Preliminary calculation from standardized SEC facts; tags and business mix require review.",
    };
  }

  async getEarningsReports(symbol: string): Promise<ProviderPayload<EarningsReports>> {
    const company = await this.resolveCompany(symbol);
    const reports = extractEarningsReports(await this.getSubmissions(company.cik));
    return {
      data: { ticker: company.ticker, cik: company.cik, reports },
      provider: "SEC EDGAR",
      sourceLabel: "SEC EDGAR 8-K Item 2.02 filing dates (official)",
      marketTime: reports[0] ?? null,
      fetchedAt: this.now().toISOString(),
      isDelayed: false,
      warning: "Past filing dates only; the next date is an estimate unless the company announced it.",
    };
  }

  async listUniverse(): Promise<ProviderPayload<UniverseSecurity[]>> {
    const data = normalizeSecUniverse(await this.request<unknown>(new URL("https://www.sec.gov/files/company_tickers_exchange.json")));
    return {
      data,
      provider: "SEC EDGAR",
      sourceLabel: "SEC company tickers and exchanges (official)",
      marketTime: null,
      fetchedAt: this.now().toISOString(),
      isDelayed: false,
      warning: "Operating-company eligibility is a preliminary rules-based classification.",
    };
  }

  protected async request<T>(url: URL): Promise<T> {
    if (!this.userAgent) {
      throw new ProviderConfigurationError(
        "SEC_USER_AGENT is required for SEC EDGAR access",
      );
    }
    return this.http.getJson<T>(url, {
      headers: {
        Accept: "application/json",
        "User-Agent": this.userAgent,
      },
    });
  }

  private normalizeCik(cik: string) {
    if (!/^\d{1,10}$/.test(cik)) throw this.invalid("SEC CIK is invalid");
    return cik.padStart(10, "0");
  }

  private invalid(message: string) {
    return new ProviderError(message, {
      code: "INVALID_DATA",
      retryable: false,
    });
  }
}
