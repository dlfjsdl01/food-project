// aT 전국 공영도매시장 정산정보 (B552845/katSale/trades) rows for garlic (12/09).

export type AtOrigin = "국산" | "수입";
export type AtGroup = { item: string; origin: AtOrigin };

export type AtTradeRow = {
  trade_date: string;
  market_code: string;
  row_no: number;
  market_name: string | null;
  item_code: string | null;
  item_name: string;
  grade_name: string | null;
  origin_code: string | null;
  origin_name: string | null;
  unit_qty: number | null;
  unit_name: string | null;
  package_name: string | null;
  total_qty: number | null;
  total_price: number | null;
  avg_price: number | null;
  low_price: number | null;
  high_price: number | null;
  trade_kind: string | null;
  corp_code: string | null;
  item_group: string;
  origin_group: AtOrigin;
};

/**
 * Item group and origin for an aT small-category name (gds_sclsf_nm).
 * Returns null for 마늘쫑 (蒜薹), which the dashboard leaves out.
 */
export function classifyAtItem(name: string, originCode: string | null | undefined): AtGroup | null {
  if (name.includes("쫑")) return null;
  const origin: AtOrigin = name.includes("(수입)") || (originCode ?? "").startsWith("800") ? "수입" : "국산";
  return { item: itemGroup(name), origin };
}

function itemGroup(name: string): string {
  if (name.startsWith("깐마늘")) return "깐마늘";
  if (name.startsWith("냉동")) return "냉동 마늘";
  if (name.startsWith("간(") || name.startsWith("다진")) return "간 마늘";
  if (name.startsWith("풋마늘")) return "풋마늘";
  if (name.startsWith("쪽마늘")) return "쪽마늘";
  if (name.includes("한지")) return "통마늘 (한지형)";
  if (/난지|대서|남도/.test(name)) return "통마늘 (난지형)";
  return "통마늘 (기타 품종)";
}

type Raw = Record<string, unknown>;

function text(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  const s = String(v).trim();
  return s === "" ? null : s;
}

function num(v: unknown): number | null {
  const s = text(v);
  if (s === null) return null;
  const n = Number(s.replace(/,/g, ""));
  return Number.isFinite(n) ? n : null;
}

/** Garlic rows of one market-day, numbered in delivery order, 마늘쫑 left out. */
export function mapAtItems(items: Raw[], tradeDate: string, marketCode: string): AtTradeRow[] {
  const rows: AtTradeRow[] = [];
  for (const it of items) {
    const name = text(it.gds_sclsf_nm);
    if (!name) continue;
    const group = classifyAtItem(name, text(it.plor_cd));
    if (!group) continue;
    rows.push({
      trade_date: tradeDate,
      market_code: marketCode,
      row_no: rows.length + 1,
      market_name: text(it.whsl_mrkt_nm),
      item_code: text(it.gds_sclsf_cd),
      item_name: name,
      grade_name: text(it.grd_nm),
      origin_code: text(it.plor_cd),
      origin_name: text(it.plor_nm),
      unit_qty: num(it.unit_qty),
      unit_name: text(it.unit_nm),
      package_name: text(it.pkg_nm),
      total_qty: num(it.unit_tot_qty),
      total_price: num(it.totprc),
      avg_price: num(it.avgprc),
      low_price: num(it.lwprc),
      high_price: num(it.hgprc),
      trade_kind: text(it.trd_se),
      corp_code: text(it.corp_cd),
      item_group: group.item,
      origin_group: group.origin,
    });
  }
  return rows;
}
