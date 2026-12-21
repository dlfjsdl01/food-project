import type { SupabaseClient } from "@supabase/supabase-js";
import { forecastYearOf } from "@/supabase/functions/_shared/supply_sheet.ts";
import type { Story } from "./model";

type Quantity = number | string | null;
type Report = {
  source_url: string | null;
  published_on: string;
  meeting: string;
  forecast_year: number | null;
  production: Quantity;
  exports: Quantity;
  opening_stock: Quantity;
  closing_stock: Quantity;
};

function eligible(s: Story) {
  return s.country === "중국" && s.stage !== "취소" &&
    s.summary_status !== "edited" && !s.summary_lines?.length &&
    /^https:\/\/scs\.moa\.gov\.cn\/jcyj\//i.test(s.canonical_url);
}

function quantity(raw: Quantity) {
  if (raw === null || !/^\d+(\.\d+)?$/.test(String(raw))) return null;
  return Number.isFinite(Number(raw)) ? Number(raw) : null;
}

const tons = (value: number) => value.toLocaleString("ko-KR", { maximumFractionDigits: 10 }) + "만 톤";

// Resolve on read so corrected/removed reports and news added after a report
// are handled without stale copies, privileged triggers, or another AI call.
export function fromReport(story: Story, reports: Report[]): Story {
  if (!eligible(story)) return story;
  const matches = reports.filter(r => r.source_url === story.canonical_url && r.published_on === story.published_at);
  if (matches.length !== 1) return story;
  const r = matches[0];
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(r.meeting)) return story;
  const year = r.forecast_year ?? forecastYearOf(r.meeting);
  if (!Number.isInteger(year) || year < 1900 || year > 2200) return story;
  const production = quantity(r.production), exports = quantity(r.exports);
  const opening = quantity(r.opening_stock), closing = quantity(r.closing_stock);
  if (!production || exports === null || closing === null) return story;
  const movement = opening === null || opening === closing ? "" :
    "으로 연초보다 " + tons(Math.abs(closing - opening)) + (closing > opening ? " 증가" : " 감소");
  return {
    ...story, reportYear: year,
    summary_lines: [
      year + "년 예상 생산량 " + tons(production),
      "예상 수출량 " + tons(exports),
      "연말 예상 재고 " + tons(closing) + movement,
    ],
    market_impact: opening !== null && closing > opening
      ? "중국의 재고가 늘고 수출 가능한 물량도 늘면 한국의 수입 단가 상승 압력이 줄어들 수 있습니다."
      : opening !== null && closing < opening
      ? "중국의 재고가 줄고 수출 가능한 물량도 줄면 한국의 수입 단가가 오를 수 있습니다."
      : "한국의 수입 단가에 미칠 영향을 판단하려면 중국이 한국에 수출하는 물량과 환율도 확인해야 합니다.",
  };
}

export async function withReportSummaries(db: SupabaseClient, rows: Story[], since = "") {
  const dates = [...new Set(rows.filter(s => s.published_at >= since && eligible(s)).map(s => s.published_at))];
  if (!dates.length) return rows;
  const { data, error } = await db.from("china_supply_reports")
    .select("source_url,published_on,meeting,forecast_year,production,exports,opening_stock,closing_stock")
    .in("published_on", dates);
  if (error || !data) return rows;
  return rows.map(s => fromReport(s, data as Report[]));
}
