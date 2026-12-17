// 한국은행 ECOS StatisticSearch: 731Y001 매매기준율 (0000053 원/위안, 0000001 원/달러).

export const ECOS_TABLE = "731Y001";
export const ECOS_ITEMS = { CNY: "0000053", USD: "0000001" } as const;
export type Currency = keyof typeof ECOS_ITEMS;

type Json = Record<string, unknown>;

/** Daily rates; ECOS's INFO-200 ("no data") is an empty result, any other RESULT code throws. */
export function parseEcosRows(json: unknown): { date: string; krw: number }[] {
  const j = json as Json;
  const result = (j?.RESULT ?? null) as Json | null;
  if (result) {
    const code = String(result.CODE ?? "");
    if (code === "INFO-200") return [];
    throw new Error(`ECOS ${code}: ${String(result.MESSAGE ?? "")}`);
  }
  const rows = ((j?.StatisticSearch as Json)?.row ?? []) as Json[];
  const out: { date: string; krw: number }[] = [];
  for (const r of rows) {
    const t = String(r.TIME ?? "");
    const v = Number(String(r.DATA_VALUE ?? "").replace(/,/g, ""));
    if (t.length !== 8 || !Number.isFinite(v)) continue;
    out.push({ date: `${t.slice(0, 4)}-${t.slice(4, 6)}-${t.slice(6, 8)}`, krw: v });
  }
  return out;
}
