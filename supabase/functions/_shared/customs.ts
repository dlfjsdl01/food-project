// 관세청 품목별 국가별 수출입실적(GW) / 품목별 수출입실적(GW) XML responses.

export type CustomsRow = {
  /** YYYY-MM */
  ym: string;
  hsCode: string;
  countryCode: string | null;
  countryName: string | null;
  weightKg: number;
  valueUsd: number;
};

function tag(xml: string, name: string): string | null {
  const m = xml.match(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`));
  return m ? m[1].trim() : null;
}

function num(v: string | null): number {
  const n = Number((v ?? "").replace(/,/g, ""));
  return Number.isFinite(n) ? n : 0;
}

/** Monthly import rows; the 총계 row is skipped. Throws on an error header. */
export function parseCustomsXml(xml: string): CustomsRow[] {
  const code = tag(xml, "resultCode") ?? tag(xml, "returnReasonCode");
  if (code === null || !/^0+$/.test(code)) {
    const msg = tag(xml, "resultMsg") ?? tag(xml, "returnAuthMsg") ?? tag(xml, "errMsg") ?? "unknown";
    throw new Error(`customs error ${code ?? "?"}: ${msg}`);
  }
  const rows: CustomsRow[] = [];
  for (const m of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const item = m[1];
    const year = tag(item, "year") ?? "";
    const ym = year.match(/^(\d{4})\.(\d{2})$/);
    if (!ym) continue;
    const hs = tag(item, "hsCd") ?? tag(item, "hsCode");
    if (!hs || !/^\d+$/.test(hs)) continue;
    const country = tag(item, "statCd");
    rows.push({
      ym: `${ym[1]}-${ym[2]}`,
      hsCode: hs,
      countryCode: country && country !== "-" ? country : null,
      countryName: country && country !== "-" ? tag(item, "statCdCntnKor1") : null,
      weightKg: num(tag(item, "impWgt")),
      valueUsd: num(tag(item, "impDlr")),
    });
  }
  return rows;
}
