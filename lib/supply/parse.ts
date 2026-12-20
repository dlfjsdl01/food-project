// Checks a typed-in supply-demand balance sheet before it is saved.

import { isIsoDay } from "@/lib/dashboard/format";
import { forecastYearOf } from "@/supabase/functions/_shared/supply_sheet.ts";

export const SUPPLY_NUMBERS = [
  { name: "planted_area", label: "재배면적", unit: "만 무" },
  { name: "yield_per_mu", label: "단위 수확량", unit: "톤/무" },
  { name: "production", label: "생산량", unit: "만 톤" },
  { name: "exports", label: "수출량", unit: "만 톤" },
  { name: "opening_stock", label: "연초 재고", unit: "만 톤" },
  { name: "closing_stock", label: "연말 재고", unit: "만 톤" },
  { name: "processing", label: "가공 소비량", unit: "만 톤" },
  { name: "wholesale_price", label: "전국 도매 평균가", unit: "위안/kg" },
] as const;

export type SupplyNumberName = (typeof SUPPLY_NUMBERS)[number]["name"];
export type SupplyValues = Record<"meeting" | "published_on" | "source_url" | SupplyNumberName, string>;
export type SupplyRow = {
  meeting: string;
  published_on: string;
  source_url: string | null;
  price_month: string | null;
  forecast_year: number;
  wholesale_price_high: number | null;
} & Record<SupplyNumberName, number | null>;

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const PLAIN_NUMBER = /^(?:0|[1-9]\d*)(?:\.\d+)?$/;
const GROUPED_NUMBER = /^[1-9]\d{0,2}(?:,\d{3})+(?:\.\d+)?$/;

function numberOf(raw: string): number | null {
  if (!PLAIN_NUMBER.test(raw) && !GROUPED_NUMBER.test(raw)) return null;
  const value = Number(raw.replaceAll(",", ""));
  return Number.isFinite(value) && value >= 0 ? value : null;
}

/** The month whose wholesale price a meeting's sheet reports: the month before the meeting. */
export function priceMonthOf(meeting: string): string {
  const [y, m] = meeting.split("-").map(Number);
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

export function isWebUrl(u: string | null | undefined): u is string {
  if (!u) return false;
  try {
    const p = new URL(u).protocol;
    return p === "http:" || p === "https:";
  } catch {
    return false;
  }
}

export function parseSupply(values: SupplyValues): { row: SupplyRow | null; errors: Partial<Record<keyof SupplyValues, string>> } {
  const errors: Partial<Record<keyof SupplyValues, string>> = {};
  const meeting = values.meeting.trim();
  const published = values.published_on.trim();
  const url = values.source_url.trim();
  if (!MONTH.test(meeting)) errors.meeting = "발표 회의를 고르세요.";
  if (!isIsoDay(published)) errors.published_on = "발표일을 입력하세요.";
  if (url && !isWebUrl(url)) errors.source_url = "http:// 또는 https://로 시작하는 주소를 넣으세요.";

  const numbers = {} as Record<SupplyNumberName, number | null>;
  let priceHigh: number | null = null;
  for (const f of SUPPLY_NUMBERS) {
    let raw = values[f.name].trim();
    const range = f.name === "wholesale_price" ? /^(.+?)\s*[-–~～]\s*(.+)$/.exec(raw) : null;
    if (range) {
      const low = numberOf(range[1].trim());
      const high = numberOf(range[2].trim());
      if (low != null && high != null && low < high) {
        raw = range[1].trim();
        priceHigh = high;
      } else {
        errors[f.name] = "0 이상의 숫자 범위는 작은 값-큰 값으로 넣으세요.";
      }
    }
    if (raw === "") {
      numbers[f.name] = null;
      continue;
    }
    const n = numberOf(raw);
    if (n == null) errors[f.name] = errors[f.name] ?? "소수는 점(1.5), 천 단위는 쉼표(1,000)로 입력하세요.";
    else numbers[f.name] = n;
  }
  if (!SUPPLY_NUMBERS.some((f) => numbers[f.name] != null) && !Object.keys(errors).length) errors.production = "숫자를 하나 이상 입력하세요.";

  if (Object.keys(errors).length) return { row: null, errors };
  return { row: { meeting, published_on: published, source_url: url || null, price_month: priceHigh == null ? priceMonthOf(meeting) : null, forecast_year: forecastYearOf(meeting), ...numbers, wholesale_price_high: priceHigh }, errors };
}
