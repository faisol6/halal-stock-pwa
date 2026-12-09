import type { DashboardDataServices } from "../contracts.ts";
import { mockFilingsService } from "./filings-service.ts";
import { mockMarketDataService } from "./market-data-service.ts";
import { mockNewsService } from "./news-service.ts";

export { DataNotFoundError } from "../contracts.ts";

export const mockDataServices: DashboardDataServices = {
  market: mockMarketDataService,
  filings: mockFilingsService,
  news: mockNewsService,
};
