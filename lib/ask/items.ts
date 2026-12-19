// Every daily series a question can be about. A model picks from these codes;
// the rows behind a code are read here, with the same sums as the morning screen.

import type { SupabaseClient } from "@supabase/supabase-js";

import { fmt } from "@/lib/dashboard/format";
import { all } from "@/lib/dashboard/load";
import { type AtDailyRow, type AtDayRow, type FxRow, type GradePriceRow, type KamisDailyRow, QUOTE_DAYS, WINDOW_DAYS, atSeries, chinaPoint, kamisSeries } from "@/lib/dashboard/model";
import { GRADES, REGIONS } from "@/supabase/functions/_shared/catalog.ts";
import { addDays } from "@/supabase/functions/_shared/kst.ts";

import type { Evidence } from "./types";

/** `note` is a second figure of the day, already worded. */
export type DayPoint = { date: string; value: number; note?: string };

export type Item = {
  code: string;
  /** As the answer names it: "국산 깐마늘 도매가". */
  name: string;
  /** "원/kg" */
  unit: string;
  digits: number;
  /** The unit as a sentence says it, after the figure: "원", and what goes before it: "1kg에 ". */
  say: { before: string; after: string };
  /** A latest value older than this is not shown as today's, as on the morning screen. */
  fresh: number;
  source: string;
  go?: Evidence["go"];
  load(db: SupabaseClient, from: string, to: string): Promise<DayPoint[]>;
};

const CHINA = { source: "중국 마늘 시세 사이트(大蒜网), 원/위안 환율(한국은행)", go: { section: "china", label: "중국 산지 시세에서 보기" } } as const;
const DOMESTIC = { section: "domestic", label: "국내 시세에서 보기" } as const;
const WON = { unit: "원/kg", digits: 0, say: { before: "1kg에 ", after: "원" } };

const fxRows = (db: SupabaseClient, currency: string, from: string, to: string) =>
  all<FxRow>(() => db.from("fx_rates").select("rate_date,currency,krw").eq("currency", currency).gte("rate_date", from).lte("rate_date", to).order("rate_date"));

async function china(db: SupabaseClient, region: string, grade: string, from: string, to: string) {
  const [quotes, fx] = await Promise.all([
    all<GradePriceRow>(() =>
      db.from("china_grade_prices").select("price_date,region,grade,low,high").eq("region", region).eq("grade", grade).gte("price_date", from).lte("price_date", to).order("price_date"),
    ),
    // a quote on a holiday uses the rate of the days before it
    fxRows(db, "CNY", addDays(from, -14), to),
  ]);
  return quotes.map((r) => chinaPoint(r, fx));
}

async function at(db: SupabaseClient, item: string, origin: string, from: string, to: string) {
  const [atDaily, atDays] = await Promise.all([
    all<AtDailyRow>(() =>
      db
        .from("at_daily")
        .select("trade_date,item_group,origin_group,volume_kg,value_krw,min_krw_per_kg,max_krw_per_kg")
        .eq("item_group", item)
        .eq("origin_group", origin)
        .gte("trade_date", from)
        .lte("trade_date", to)
        .order("trade_date"),
    ),
    all<AtDayRow>(() => db.from("at_days").select("trade_date,markets,row_count,complete").eq("complete", true).gte("trade_date", from).lte("trade_date", to).order("trade_date")),
  ]);
  return atSeries({ atDaily, atDays, date: to }, item, origin);
}

const AT: [string, string, string][] = [
  ["peeled", "깐마늘", "국산"],
  ["peeled_import", "깐마늘", "수입"],
  ["frozen_import", "냉동 마늘", "수입"],
  ["whole_nanji", "통마늘 (난지형)", "국산"],
  ["whole_hanji", "통마늘 (한지형)", "국산"],
  ["whole_other", "통마늘 (기타 품종)", "국산"],
  ["whole_import", "통마늘 (기타 품종)", "수입"],
  ["minced", "간 마늘", "국산"],
  ["green", "풋마늘", "국산"],
  ["clove", "쪽마늘", "국산"],
];
const KAMIS: [string, string, string, string, "wholesale" | "retail"][] = [
  ["peeled_wholesale", "국산 깐마늘 도매 조사 가격", "258", "", "wholesale"],
  ["peeled_retail", "국산 깐마늘 소매가", "258", "", "retail"],
  ["whole_nanji_wholesale", "피마늘 난지(대서) 도매 조사 가격", "244", "난지(대서)", "wholesale"],
  ["whole_hanji_wholesale", "피마늘 한지 도매 조사 가격", "244", "한지", "wholesale"],
];

export const ITEMS: Item[] = [
  ...REGIONS.flatMap((r) =>
    GRADES.flatMap((g): Item[] => {
      const name = `${r.ko.replace(" 종합", "")} ${g.ko}`;
      return [
        {
          code: `cn.${r.key}.${g.key}`,
          name,
          ...WON,
          fresh: QUOTE_DAYS,
          ...CHINA,
          load: async (db, from, to) =>
            (await china(db, r.key, g.key, from, to)).flatMap((p) => (p.krw == null ? [] : [{ date: p.date, value: p.krw, note: `1근에 ${fmt(p.low, 2)}–${fmt(p.high, 2)}위안` }])),
        },
        {
          code: `cny.${r.key}.${g.key}`,
          name: `${name} 위안 값`,
          unit: "위안/근",
          digits: 2,
          say: { before: "1근에 ", after: "위안" },
          fresh: QUOTE_DAYS,
          ...CHINA,
          source: "중국 마늘 시세 사이트(大蒜网)",
          load: async (db, from, to) => (await china(db, r.key, g.key, from, to)).map((p) => ({ date: p.date, value: p.mid })),
        },
      ];
    }),
  ),
  ...AT.flatMap(([key, item, origin]): Item[] => {
    const common = { fresh: WINDOW_DAYS, source: "전국 도매시장 거래가 (aT)", go: DOMESTIC };
    return [
      {
        code: `at.${key}`,
        name: `${origin} ${item} 도매가`,
        ...WON,
        ...common,
        load: async (db, from, to) => (await at(db, item, origin, from, to)).map((p) => ({ date: p.date, value: p.value, note: `거래량 ${fmt(p.kg / 1000, 1)}톤` })),
      },
      {
        code: `atkg.${key}`,
        name: `${origin} ${item} 도매 거래량`,
        unit: "톤",
        digits: 1,
        say: { before: "", after: "톤" },
        ...common,
        load: async (db, from, to) => (await at(db, item, origin, from, to)).map((p) => ({ date: p.date, value: p.kg / 1000 })),
      },
    ];
  }),
  ...KAMIS.map(
    ([key, name, code, variety, kind]): Item => ({
      code: `kamis.${key}`,
      name,
      ...WON,
      fresh: WINDOW_DAYS,
      source: "도·소매 조사 가격 (KAMIS)",
      go: DOMESTIC,
      load: async (db, from, to) =>
        kamisSeries(
          {
            date: to,
            kamis: await all<KamisDailyRow>(() =>
              db
                .from("kamis_daily")
                .select("survey_date,kind,item_code,item_name,row_variety,unit,unit_size,unit_price,krw_per_kg,market_count")
                .eq("item_code", code)
                .eq("row_variety", variety)
                .eq("kind", kind)
                .gte("survey_date", from)
                .lte("survey_date", to)
                .order("survey_date"),
            ),
          },
          code,
          variety,
          kind,
        ),
    }),
  ),
  ...(
    [
      ["fx.cny", "원/위안 환율", "CNY", "1위안에 "],
      ["fx.usd", "원/달러 환율", "USD", "1달러에 "],
    ] as const
  ).map(
    ([code, name, currency, before]): Item => ({
      code,
      name,
      unit: "원",
      digits: 2,
      say: { before, after: "원" },
      fresh: QUOTE_DAYS,
      source: "환율 (한국은행)",
      load: async (db, from, to) => (await fxRows(db, currency, from, to)).map((r) => ({ date: r.rate_date, value: Number(r.krw) })),
    }),
  ),
];

const BY_CODE = new Map(ITEMS.map((i) => [i.code, i]));
export const itemOf = (code: string) => BY_CODE.get(code) ?? null;

/** The codes as a model is told them. Regions and grades are listed once, not multiplied out. */
export const ITEM_GUIDE = [
  `cn.<산지>.<등급> = 중국 산지 값(원/kg). 산지: ${REGIONS.map((r) => `${r.key}=${r.ko}`).join(", ")}. 등급: ${GRADES.map((g) => `${g.key}=${g.ko}`).join(", ")}. 산지를 말하지 않으면 jinxiang, 등급을 말하지 않으면 ybhj.`,
  "cny.<산지>.<등급> = 같은 값을 위안/근으로. 위안으로 물었을 때만 쓴다.",
  ...AT.map(([key, item, origin]) => `at.${key} = ${origin} ${item} 도매시장 거래가`),
  "atkg.<at과 같은 이름> = 그 품목의 도매시장 거래량(톤)",
  ...KAMIS.map(([key, name]) => `kamis.${key} = ${name}`),
  "fx.cny = 원/위안 환율, fx.usd = 원/달러 환율",
].join("\n");
