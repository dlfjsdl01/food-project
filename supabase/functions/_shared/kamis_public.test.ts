import { expect, it } from "vitest";
import { itemUrl, pages, parseItemPage } from "./kamis_public";
import type { KamisRow } from "./kamis";

const ref: KamisRow = {
  survey_date: "2026-12-17", kind: "wholesale", item_code: "244", item_name: "피마늘",
  variety_name: "한지", grade_name: "상품", market_code: "0110211", market_name: "가락도매",
  region_name: "서울", unit_size: 10, unit: "kg", price: 100000, converted_price: 10000,
};
const date = "2026-12-18";
const query = new URL(itemUrl(date, pages[0])).searchParams;
const html = Array.from(query, ([k, v]) => '<input id="' + k + '" value="' + v + '">').join("") +
  '<h4>등급 : 상품, 단위 : 10kg</h4><table id="itemTable_1">' +
  '<tr><th>구분</th><th>당일<br/>12/18</th><th>1일전<br>12/17</th></tr>' +
  '<tr><td>평균</td><td>130,000</td></tr>' +
  '<tr><td class="first cell_tit1">서울</td><td class="cell_tit2">한지</td><td>130,000</td><td>100,000</td></tr>' +
  '<tr><td class="first cell_tit1">대구</td><td class="cell_tit2">한지</td><td>-</td><td>120,000</td></tr></table>';

it("uses same-day market prices only and derives won/kg from the checked weight", () => {
  expect(parseItemPage(html, date, pages[0], [ref])).toEqual([{ ...ref, survey_date: date, price: 130000, converted_price: 13000 }]);
  expect(parseItemPage(html.replace("당일<br/>12/18", "1일전<br/>12/17"), date, pages[0], [ref])).toEqual([]);
});
it("rejects mismatched dates, weights, averages, market ambiguity and layout changes", () => {
  for (const broken of [html.replace(date, ref.survey_date), html.replace("12/18", "12/17"),
    html.replace("10kg", "20kg"), html.replace("130,000", "119,000"), html.replace("itemTable", "other")]) {
    expect(() => parseItemPage(broken, date, pages[0], [ref])).toThrow();
  }
  expect(() => parseItemPage(html, date, pages[0], [ref, { ...ref, market_code: "123" }])).toThrow();
});
