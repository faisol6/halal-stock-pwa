import type {CompanyExclusion} from "../../lib/company-exclusions.ts";
import {resolveCompanyExclusion} from "../../lib/company-exclusions.ts";
interface DiscoveryUniverseDependencies {
  exclusions?:()=>Promise<CompanyExclusion[]>;
  priorityTickers: string[];
  listCatalog: () => Promise<string[]>;
  loadSaved?: () => Promise<string[]>;
  listNewsTickers?: () => Promise<string[]>;
}

function unique(tickers: string[]) {
  return [...new Set(tickers)];
}

export function createDiscoveryUniverseLoader({
  priorityTickers,
  exclusions,
  listCatalog,
  loadSaved,
  listNewsTickers,
}: DiscoveryUniverseDependencies) {
  return async () => {
    let catalog: string[];
    try { catalog=await listCatalog(); }
    catch { catalog=await loadSaved?.()??[]; }
    if(!catalog.length)catalog=await loadSaved?.()??[];
    const allowed=new Set(catalog);
    let news:string[]=[];
    try { news=(await listNewsTickers?.()??[]).filter((ticker)=>allowed.has(ticker)); } catch { /* cached universe remains usable */ }
    const records=await exclusions?.().catch(()=>[])??[];
    return unique([...news,...priorityTickers,...catalog]).filter(t=>!resolveCompanyExclusion(t,undefined,records));
  };
}
