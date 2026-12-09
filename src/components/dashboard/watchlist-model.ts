import type { StockSummary } from "../../types/market.ts";

export function addWatchlistStock(stocks:StockSummary[],stock:StockSummary):StockSummary[]{
  return stocks.some((item)=>item.ticker===stock.ticker) ? stocks.map((item)=>({...item})) : [...stocks.map((item)=>({...item})),{...stock}];
}

export function removeWatchlistTicker(stocks:StockSummary[],ticker:string):StockSummary[]{
  return stocks.filter((item)=>item.ticker!==ticker.trim().toUpperCase()).map((item)=>({...item}));
}

export function moveWatchlistTicker(stocks:StockSummary[],ticker:string,direction:"up"|"down"):StockSummary[]{
  const next=stocks.map((item)=>({...item}));
  const index=next.findIndex((item)=>item.ticker===ticker.trim().toUpperCase());
  const target=direction==="up"?index-1:index+1;
  if(index<0||target<0||target>=next.length)return next;
  [next[index],next[target]]=[next[target],next[index]];
  return next;
}
