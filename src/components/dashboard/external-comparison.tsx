import { googleFinanceUrl } from "./external-comparison-model";

export { googleFinanceUrl } from "./external-comparison-model";

export function ExternalComparison({ ticker, exchange }: { ticker: string; exchange?: string | null }) {
  return (
    <div className="mt-3 rounded-lg border border-sky-400/10 bg-sky-400/[0.04] px-3 py-2 text-[10px] text-slate-500">
      <a
        href={googleFinanceUrl(ticker, exchange)}
        target="_blank"
        rel="noreferrer"
        className="font-semibold text-sky-300 hover:text-sky-200"
      >
        เปิดตรวจเทียบใน Google Finance ↗
      </a>
      <span className="ml-2">ตรวจด้วยตนเองเท่านั้น · ระบบไม่ดึงหรืออ่านค่าจาก Google</span>
    </div>
  );
}
