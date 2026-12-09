import type { Catalyst } from "../../types/news";
import type { DataSourceMeta } from "../../types/data-source";
import { StatusBadge } from "../ui/status-badge";
import { CatalystFilters } from "./catalyst-filters";
import {
  filterCatalysts,
  CATALYST_SHORTCUTS,
  formatRelativeAge,
  getCatalystCopy,
  thaiTranslationUrl,
  newsTrustLabel,
  type CatalystShortcut,
} from "./catalyst-model";

interface CatalystFeedProps {
  items: Catalyst[];
  meta: DataSourceMeta;
  filter: CatalystShortcut;
  onFilterChange: (value: CatalystShortcut) => void;
  state?: "loading" | "ready" | "error";
}

const sentimentTone = {
  POSITIVE: "positive",
  NEGATIVE: "negative",
  MIXED: "warning",
  NEUTRAL: "neutral",
} as const;

export function CatalystFeed({
  items,
  meta,
  filter,
  onFilterChange,
  state = "ready",
}: CatalystFeedProps) {
  const visibleItems = filterCatalysts(items, filter);
  const trustLabel = newsTrustLabel(meta);
  const usesMockFixtures = meta.status === "MOCK_FALLBACK" || items.some((item) => item.sourceUrl.includes("example.com/mock"));

  return (
    <div className="space-y-4">
      <CatalystFilters value={filter} onChange={onFilterChange} />

      {state === "loading" ? (
        <div className="grid gap-3 lg:grid-cols-2">
          {[0, 1, 2, 3].map((item) => (
            <div key={item} className="h-40 animate-pulse rounded-xl bg-white/[0.025]" />
          ))}
        </div>
      ) : state === "error" ? (
        <div className="rounded-xl border border-rose-400/15 bg-rose-400/5 px-4 py-8 text-center text-xs text-rose-200">
          โหลดข่าวไม่สำเร็จ / Unable to load catalyst feed
        </div>
      ) : visibleItems.length === 0 ? (
        <div className="rounded-xl border border-dashed border-white/10 px-4 py-10 text-center">
          <p className="text-sm font-semibold text-slate-300">ไม่พบข่าวในตัวกรองนี้</p>
          <p className="mt-1 text-xs text-slate-600">No catalysts match this filter.</p>
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {visibleItems.map((item) => {
            const copy = getCatalystCopy(item);
            return (
              <article
              key={item.id}
              className="rounded-xl border border-white/7 bg-white/[0.02] p-4 transition hover:border-white/15"
            >
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge tone={usesMockFixtures || meta.status === "STALE_CACHE" ? "warning" : "info"}>{trustLabel}</StatusBadge>
                {item.hot && <StatusBadge tone="warning">ประเด็นเด่น</StatusBadge>}
                <StatusBadge tone={sentimentTone[item.sentiment]}>
                  {{POSITIVE:"เชิงบวก",NEGATIVE:"เชิงลบ",MIXED:"มีทั้งบวกและลบ",NEUTRAL:"ไม่ชัดเจน"}[item.sentiment]}
                </StatusBadge>
                <StatusBadge tone="info">{CATALYST_SHORTCUTS.find(shortcut=>shortcut.value===item.category.toLowerCase())?.label ?? item.category}</StatusBadge>
                <span className="ml-auto text-[10px] text-slate-600">
                  <time dateTime={item.publishedAt} title={new Date(item.publishedAt).toLocaleString("th-TH")}>{formatRelativeAge(item.publishedAt)}</time>
                </span>
              </div>
              <h3 className="mt-3 text-sm font-semibold leading-snug text-slate-100">
                {copy.headline}
              </h3>
              <p className="mt-2 text-sm leading-6 text-slate-300">
                {copy.summary}
              </p>
              {item.thaiSummaryKind === "RULE_BASED_IMPACT" && (
                <p className="mt-2 text-[11px] leading-5 text-amber-200">สรุปผลกระทบภาษาไทยตามกฎ · ไม่ใช่คำแปลเต็มบทความ</p>
              )}
              <details className="mt-3 text-xs leading-6 text-slate-400">
                  <summary className="cursor-pointer hover:text-sky-300">
                    ดูข้อความภาษาอังกฤษต้นฉบับ
                  </summary>
                  {copy.englishHeadline !== copy.headline ? <p className="mt-1">{copy.englishHeadline}</p> : null}
                  <p>{copy.englishSummary}</p>
                </details>
              <footer className="mt-4 flex flex-wrap items-end justify-between gap-3 border-t border-white/6 pt-3">
                <div>
                  <p className="text-[11px] leading-5 text-slate-400">{item.source} · {new Date(item.publishedAt).toLocaleString("th-TH")} · ผลกระทบ{{HIGH:"สูง",MEDIUM:"ปานกลาง",LOW:"ต่ำ"}[item.impact]}</p>
                  <p className="mt-1 text-[10px] font-bold tracking-wider text-sky-300">
                    {item.tickers.join(" · ")}
                  </p>
                </div>
                <div className="flex flex-wrap gap-3">
                <a href={thaiTranslationUrl(item)} target="_blank" rel="noopener noreferrer" className="text-xs font-semibold text-emerald-200 hover:underline" title="เปิด Google Translate เพื่อแปลหัวข่าวและคำโปรยภาษาอังกฤษ">
                  แปลไทยด้วย Google ↗
                </a>
                <a
                  href={item.sourceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="shrink-0 text-xs font-semibold text-sky-300 hover:underline"
                >
                  อ่านต้นทาง ↗
                </a>
                </div>
              </footer>
            </article>
            );
          })}
        </div>
      )}

      <p className="text-xs leading-6 text-slate-400">
        {usesMockFixtures
          ? "กำลังแสดงข่าวจำลองแทนแหล่งข่าวที่ใช้ไม่ได้ — ไม่ใช่ข่าวจริงหรือข่าวสด"
          : "ข่าวต้นฉบับจากแหล่งสาธารณะ · สรุปไทยตามกฎอาจตีความคลาดเคลื่อน โปรดอ่านต้นทางก่อนตัดสินใจ · ไม่ใช่คำแนะนำลงทุน"}
      </p>
      <p className="text-xs leading-6 text-slate-400">ปุ่มแปลไทยเปิด Google Translate ในแท็บใหม่ เพื่อแปลหัวข่าวและคำโปรยที่ได้รับจากแหล่งข่าว</p>
    </div>
  );
}
