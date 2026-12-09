const supportedExchanges = new Set(["NASDAQ", "NYSE", "NYSEAMERICAN"]);

export function googleFinanceUrl(ticker: string, exchange?: string | null): string {
  const normalizedTicker = ticker.trim().toUpperCase();
  const normalizedExchange = exchange?.trim().toUpperCase() ?? null;
  if (normalizedExchange && supportedExchanges.has(normalizedExchange)) {
    return `https://www.google.com/finance/quote/${encodeURIComponent(`${normalizedTicker}:${normalizedExchange}`)}`;
  }
  return `https://www.google.com/finance/?q=${encodeURIComponent(normalizedTicker)}`;
}
