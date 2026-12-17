// KAMIS 기간별 중도매인 가격 / 소매가격 (data.go.kr edition) rows.

export type KamisKind = "wholesale" | "retail";

export type KamisRow = {
  survey_date: string;
  kind: KamisKind;
  item_code: string;
  item_name: string;
  variety_name: string;
  grade_name: string;
  market_code: string;
  market_name: string;
  region_name: string | null;
  unit: string | null;
  unit_size: number | null;
  price: number;
  converted_price: number | null;
};

type Raw = Record<string, unknown>;

function text(v: unknown): string {
  return v === undefined || v === null ? "" : String(v).trim();
}

function num(v: unknown): number | null {
  const s = text(v).replace(/,/g, "");
  if (s === "" || s === "-") return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

function isoDate(ymd: string): string {
  const d = ymd.replace(/-/g, "");
  return `${d.slice(0, 4)}-${d.slice(4, 6)}-${d.slice(6, 8)}`;
}

/** Rows with a published price; a market with no price that day is skipped, not stored as zero. */
export function mapKamisItems(items: Raw[], kind: KamisKind): KamisRow[] {
  const rows: KamisRow[] = [];
  for (const it of items) {
    const price = num(it.exmn_dd_prc);
    const date = text(it.exmn_ymd);
    if (price === null || price <= 0 || date.length < 8) continue;
    rows.push({
      survey_date: isoDate(date),
      kind,
      item_code: text(it.item_cd),
      item_name: text(it.item_nm),
      variety_name: text(it.vrty_nm),
      grade_name: text(it.grd_nm),
      market_code: text(it.mrkt_cd),
      market_name: text(it.mrkt_nm),
      region_name: text(it.sgg_nm) || null,
      unit: text(it.unit) || null,
      unit_size: num(it.unit_sz),
      price,
      converted_price: num(it.exmn_dd_cnvs_prc),
    });
  }
  return rows;
}
