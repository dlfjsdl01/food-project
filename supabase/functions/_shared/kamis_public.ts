// Public KAMIS item pages. Only the explicit same-day column is eligible.
// Resolve market identity from earlier API rows. Never guess codes from a city.
import type { KamisKind, KamisRow } from "./kamis.ts";

export type Page = { kind: KamisKind; item: string; variety: string; kg: number };
export const pages: Page[] = [
  { kind: "wholesale", item: "244", variety: "03", kg: 10 },
  { kind: "wholesale", item: "244", variety: "CC", kg: 10 },
  { kind: "wholesale", item: "258", variety: "", kg: 20 },
  { kind: "retail", item: "258", variety: "01", kg: 1 },
];

export function itemUrl(date: string, page: Page) {
  const section = page.kind === "retail" ? "agricultureRetail" : "wholesale";
  const params = new URLSearchParams({
    itemcategorycode: "200", itemcode: page.item, kindcode: page.variety, regday: date,
    productrankcode: "0", convert_kg_yn: "N",
  });
  return "https://www.kamis.or.kr/customer/price/" + section + "/item.do?" + params;
}

function clean(s: string) {
  return s.replace(/<[^>]*>/g, "").replace(/&nbsp;|\s/g, "");
}
function cells(row: string) {
  return Array.from(row.matchAll(/<t[hd]\b([^>]*)>([\s\S]*?)<\/t[hd]>/gi), (m) => ({ attrs: m[1], value: clean(m[2]) }));
}
function price(value: string) {
  if (!/^(?:[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(value)) throw new Error("invalid KAMIS price");
  return Number(value.replace(/,/g, ""));
}

export function parseItemPage(html: string, date: string, page: Page, refs: KamisRow[]): KamisRow[] {
  const query = new URL(itemUrl(date, page)).searchParams;
  for (const field of ["regday", "itemcategorycode", "itemcode", "kindcode", "convert_kg_yn"]) {
    const input = html.match(new RegExp('<input\\b[^>]*\\sid="' + field + '"[^>]*>', "i"))?.[0];
    if (input?.match(/\svalue="([^"]*)"/)?.[1] !== query.get(field)) throw new Error("wrong KAMIS selection");
  }
  const result: KamisRow[] = [];
  const unique = new Set<string>();
  const tables = [...html.matchAll(/<table\b[^>]*\bid="itemTable_(\d+)"[^>]*>([\s\S]*?)<\/table>/gi)];
  if (!tables.length) throw new Error("no KAMIS table");
  for (const table of tables) {
    const heading = clean(html.slice(Math.max(0, table.index! - 12000), table.index));
    const info = [...heading.matchAll(/(상품|중품),단위:(\d+)kg/g)].pop();
    if (!info || Number(info[2]) !== page.kg) throw new Error("wrong KAMIS unit");
    const grade = info[1];
    const rows = Array.from(table[2].matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi), (m) => cells(m[1]));
    const header = rows[0]?.[1]?.value;
    if (rows[0]?.[0]?.value !== "구분" || !header) throw new Error("wrong KAMIS header");
    if (!header.startsWith("당일")) {
      if (/^\d+일전/.test(header)) continue;
      throw new Error("unrecognized KAMIS date");
    }
    const md = header.match(/^당일(\d{1,2})\/(\d{1,2})$/);
    if (!md || Number(md[1]) !== Number(date.slice(5, 7)) || Number(md[2]) !== Number(date.slice(8))) {
      throw new Error("wrong KAMIS date");
    }
    const values: number[] = [];
    let region = "";
    for (const row of rows) {
      const index = row.findIndex((c) => /\bcell_tit2\b/.test(c.attrs));
      if (index < 0) continue;
      const city = row.find((c) => /\bcell_tit1\b/.test(c.attrs));
      if (city) region = city.value;
      const label = row[index].value;
      const value = row[index + 1]?.value;
      if (value === "-") continue;
      const amount = price(value);
      const code = row[index].attrs.match(/\bdata-value="(\d+)"/)?.[1];
      const matches = refs.filter((r) => r.kind === page.kind && r.item_code === page.item &&
        r.grade_name === grade && r.unit === "kg" && Number(r.unit_size) === page.kg &&
        (page.kind === "retail" ? r.market_code === code && clean(r.market_name) === label :
          r.region_name === region && clean(r.variety_name) === label));
      const ref = matches[0];
      if (!ref || matches.some((r) => r.market_code !== ref.market_code || r.variety_name !== ref.variety_name)) {
        throw new Error("ambiguous KAMIS market");
      }
      const key = [grade, ref.market_code, ref.variety_name].join("/");
      if (unique.has(key)) throw new Error("duplicate KAMIS market");
      unique.add(key);
      values.push(amount);
      result.push({ ...ref, survey_date: date, unit_size: page.kg, price: amount, converted_price: amount / page.kg });
    }
    const avg = rows.find((r) => r[0]?.value === "평균")?.[1]?.value;
    if (avg === "-" && !values.length) continue;
    if (!avg || !values.length || Math.abs(values.reduce((a, b) => a + b, 0) / values.length - price(avg)) > 1) {
      throw new Error("KAMIS average mismatch");
    }
  }
  return result;
}
