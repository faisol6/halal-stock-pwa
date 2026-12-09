import { MOCK_CATALYSTS } from "../../data/mock-news.ts";
import type { NewsService } from "../contracts.ts";

export const mockNewsService: NewsService = {
  async listCatalysts(filter = {}) {
    return MOCK_CATALYSTS.filter((item) => {
      const tickerMatches = filter.ticker
        ? item.tickers.includes(filter.ticker.trim().toUpperCase())
        : true;

      return (
        tickerMatches &&
        (filter.category ? item.category === filter.category : true) &&
        (filter.sentiment ? item.sentiment === filter.sentiment : true) &&
        (filter.impact ? item.impact === filter.impact : true) &&
        (filter.hot === undefined ? true : item.hot === filter.hot)
      );
    }).map((item) => ({ ...item, tickers: [...item.tickers] }));
  },
};
