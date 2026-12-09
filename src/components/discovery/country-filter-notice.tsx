import {companyExclusion,countryFilterDescription} from "../../lib/company-exclusions";
import type {CompanyExclusion} from "../../lib/company-exclusions";

export function CountryFilterNotice({exclusions=[]}:{exclusions?:CompanyExclusion[]}){
 const known=companyExclusion("TEVA")!;
 const records=[...new Map([known,...exclusions].map(e=>[e.cik,e])).values()];
 return <details className="mt-3 rounded-xl border border-slate-300/10 bg-slate-300/5 px-3 py-2 text-xs leading-6 text-slate-300">
  <summary className="cursor-pointer">เปิดตัวกรองประเทศ · ไม่รับบริษัทที่ตั้งในอิสราเอล</summary>
  <p className="mt-2">{countryFilterDescription}</p>
  <p className="text-slate-400">ตรวจข้อมูลประเทศจาก SEC เมื่อสแกนได้ · ยังไม่ใช่การตรวจครบทุกบริษัท บริษัทที่ไม่มีข้อมูลประเทศอาจยังปรากฏ โปรดตรวจเพิ่มก่อนตัดสินใจ · แยกจากการตรวจ Halal</p>
  <ul className="mt-2 space-y-2">{records.map(e=><li key={e.cik}><span className="font-semibold text-sky-200">{e.ticker}</span> · {e.reason} · <a href={e.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-sky-300 underline">หลักฐาน SEC</a><span className="block text-[10px] text-slate-500">ตรวจหลักฐาน {new Date(e.checkedAt).toLocaleDateString("th-TH",{timeZone:"Asia/Bangkok"})}</span></li>)}</ul>
 </details>;
}
