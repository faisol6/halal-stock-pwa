export interface CompanyExclusion {
 ticker:string;
 cik:string;
 country:"IL";
 basis:"INCORPORATION"|"PRINCIPAL_BUSINESS_ADDRESS";
 reason:string;
 sourceUrl:string;
 checkedAt:string;
}

// Direct corporate location only; partners, shareholders and personal identity are not criteria.
export const countryFilterDescription="ซ่อนบริษัทที่ยืนยันว่าจดทะเบียนหรือมีที่ตั้งธุรกิจหลักในอิสราเอล · ไม่เหมารวมจากคู่ค้าหรือข่าว";
const teva:CompanyExclusion={
 ticker:"TEVA",cik:"0000818686",country:"IL",basis:"PRINCIPAL_BUSINESS_ADDRESS",
 reason:"SEC ระบุที่ตั้งธุรกิจหลักของ Teva ที่ Tel Aviv, Israel",
 sourceUrl:"https://www.sec.gov/Archives/edgar/data/818686/000119312526034532/0001193125-26-034532-index.htm",
 checkedAt:"2026-10-01T00:00:00.000Z",
};
const normalizedCik=(x:unknown):string|null=>/^\d{1,10}$/.test(String(x??""))?String(x).padStart(10,"0"):null;
const object=(x:unknown):x is Record<string,unknown>=>typeof x==="object"&&x!==null;
export function isCompanyExclusion(x:unknown):x is CompanyExclusion{
 if(!object(x)||typeof x.ticker!=="string"||!normalizedCik(x.cik)||x.country!=="IL"||!["INCORPORATION","PRINCIPAL_BUSINESS_ADDRESS"].includes(String(x.basis))||typeof x.reason!=="string"||typeof x.checkedAt!=="string"||!Number.isFinite(Date.parse(x.checkedAt))||typeof x.sourceUrl!=="string")return false;
 try{const u=new URL(x.sourceUrl);return u.protocol==="https:"&&!u.username&&!u.password&&["www.sec.gov","data.sec.gov"].includes(u.hostname);}catch{return false;}
}
export function companyExclusion(ticker:string,cik?:string|null,evidence?:CompanyExclusion|null):CompanyExclusion|null{
 const identity=normalizedCik(cik);
 if(identity===teva.cik||!identity&&ticker.trim().toUpperCase()===teva.ticker)return {...teva,ticker:ticker.trim().toUpperCase()};
 if(evidence&&isCompanyExclusion(evidence)&&(identity===normalizedCik(evidence.cik)||!identity&&evidence.ticker.trim().toUpperCase()===ticker.trim().toUpperCase()))return {...evidence,ticker:ticker.trim().toUpperCase()};
 return null;
}
export function parseSecCompanyExclusion(payload:unknown,company:{ticker:string;cik:string},now:Date):CompanyExclusion|null{
 const cik=normalizedCik(company.cik);
 if(!object(payload)||!cik||normalizedCik(payload.cik)!==cik)return null;
 // SEC uses L3 for Israel. IL in SEC location fields is Illinois, not Israel.
 const israel=(code:unknown,description:unknown)=>code==="L3"||typeof description==="string"&&description.trim().toUpperCase()==="ISRAEL";
 const addresses=object(payload.addresses)?payload.addresses:null;
 const business=addresses&&object(addresses.business)?addresses.business:null;
 const basis=israel(payload.stateOfIncorporation,payload.stateOfIncorporationDescription)?"INCORPORATION":business&&israel(business.stateOrCountry,business.stateOrCountryDescription)?"PRINCIPAL_BUSINESS_ADDRESS":null;
 if(!basis)return null;
 return {ticker:company.ticker,cik,country:"IL",basis,reason:basis==="INCORPORATION"?"SEC ระบุประเทศที่จดทะเบียน: Israel":"SEC ระบุที่ตั้งธุรกิจหลัก: Israel",sourceUrl:`https://data.sec.gov/submissions/CIK${cik}.json`,checkedAt:now.toISOString()};
}
export function resolveCompanyExclusion(ticker:string,cik:string|undefined,records:readonly CompanyExclusion[]):CompanyExclusion|null{
 const identity=normalizedCik(cik);
 const evidence=records.find(e=>identity?normalizedCik(e.cik)===identity:e.ticker.toUpperCase()===ticker.trim().toUpperCase());
 return companyExclusion(ticker,cik,evidence);
}
