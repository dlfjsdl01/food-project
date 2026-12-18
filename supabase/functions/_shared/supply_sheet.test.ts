import { describe, expect, it } from "vitest";

import { type Sheet, checkSheet, listUrl, parseSupplyList, readSheetPost, reportFromSheet, settleSheet } from "./supply_sheet.ts";

// Figures of the ministry's September 2026 sheet, last column.
const SEP: Sheet = {
  label: "2026年（9月预测）", total_supply: 1942, opening_stock: 297, planted_area: 1283, production: 1645, yield_per_mu: 1.28, imports: 0.04,
  total_demand: 1942, domestic_consumption: 1267, fresh: 547, processing: 449, seed: 223, loss: 48, exports: 338, closing_stock: 337,
  wholesale_price: "9000-10000",
};
const NOTICE = { meeting: "2026-09", publishedOn: "2026-09-22", url: "https://scs.moa.gov.cn/jcyj/202610/t20261009_6488437.htm" };

const li = (href: string, title: string, day: string) =>
  `<li ><a href="${href}" target="_blank" title='${title}'><span class="sj_gztzle">${title}</span><span class="sj_gztzri">${day}</span></a></li>`;

describe("supply sheet list", () => {
  it("picks the detailed sheet of each meeting and leaves the popular edition and other posts", () => {
    const html =
      li("./202610/t20261009_6488439.htm", "中国大蒜供需平衡表大众版（2026年9月会商发布）", "2026-09-22") +
      li("./202610/t20261009_6488437.htm", "中国大蒜年度供需平衡表详细版（2026年9月会商发布）", "2026-09-22") +
      li("./202503/t20250321_6472101.htm", "中国大蒜供需形势分析", "2025-03-21") +
      li("./202512/t20251217_6479840.htm", "中国大蒜年度供需平衡表（2025年12月会商发布）", "2025-12-17");
    expect(parseSupplyList(html)).toEqual([
      NOTICE,
      { meeting: "2025-12", publishedOn: "2025-12-17", url: "https://scs.moa.gov.cn/jcyj/202512/t20251217_6479840.htm" },
    ]);
  });

  it("reads only the host that allows it", () => {
    expect(listUrl(0)).toBe("https://scs.moa.gov.cn/jcyj/index.htm");
    expect(listUrl(2)).toBe("https://scs.moa.gov.cn/jcyj/index_2.htm");
    expect(parseSupplyList(li("https://www.moa.gov.cn/x/t1.htm", "中国大蒜年度供需平衡表（2026年12月会商发布）", "2026-12-17"))).toEqual([]);
  });
});

describe("supply sheet post", () => {
  it("reads the last column of a table in the post", () => {
    const rows = [
      ["指标", "单位", "2024年", "2025年（6月预测）"], ["总供给", "万吨", "1668", "1861↑"], ["期初库存", "万吨", "288", "269"], ["面积", "万亩", "1131", "1188"],
      ["产量", "万吨", "1380", "1592↑"], ["单产", "吨/亩", "1.22", "1.34↑"], ["进口量", "万吨", "0.04", "0.04"], ["总需求", "万吨", "1668", "1861↑"],
      ["国内消费量", "万吨", "1119", "1236↑"], ["其中：鲜食消费量", "万吨", "482", "552↑"], ["加工消费量", "万吨", "364", "411↑"], ["种用消费量", "万吨", "232", "232"],
      ["损耗量", "万吨", "41", "41"], ["出口量", "万吨", "280", "310↑"], ["期末库存", "万吨", "269", "315↑"], ["国内市场批发均价", "元/吨", "10000-11000", "9000-10000↓"],
    ];
    const html = `<div class=TRS_Editor><table>${rows.map((r) => `<tr>${r.map((c) => `<td><p><span>${c}</span>&nbsp;</p></td>`).join("")}</tr>`).join("")}</table></div>`;
    expect(readSheetPost(html, NOTICE.url).table).toEqual({
      label: "2025年（6月预测）", total_supply: 1861, opening_stock: 269, planted_area: 1188, production: 1592, yield_per_mu: 1.34, imports: 0.04,
      total_demand: 1861, domestic_consumption: 1236, fresh: 552, processing: 411, seed: 232, loss: 41, exports: 310, closing_stock: 315, wholesale_price: "9000-10000",
    });
  });

  it("finds a picture attached as a file or embedded in the post, not the page's icons", () => {
    const icon = `<img src="/images/gov-links-arrow-icon1_03.png" />`;
    expect(readSheetPost(`<div class=TRS_Editor><img src="./W020251217600025965966.png" alt="" /></div>${icon}`, "https://scs.moa.gov.cn/jcyj/202512/t20251217_6479840.htm")).toEqual({
      table: null,
      images: ["https://scs.moa.gov.cn/jcyj/202512/W020251217600025965966.png"],
    });
    expect(readSheetPost(`<div class=TRS_Editor><img src="data:image/png;base64,iVBORw0KGgo=" /></div>${icon}`, NOTICE.url).images).toEqual(["data:image/png;base64,iVBORw0KGgo="]);
  });
});

describe("supply sheet checks", () => {
  it("accepts the published figures", () => {
    expect(checkSheet(SEP)).toBeNull();
  });

  it.each([
    ["opening_stock", 279],
    ["exports", 388],
    ["processing", 499],
    ["total_demand", 1924],
    ["planted_area", 1383],
    ["closing_stock", null],
    ["label", "2026年"],
  ])("refuses a sheet whose %s was misread as %s", (key, value) => {
    expect(checkSheet({ ...SEP, [key]: value })).toEqual(expect.any(String));
  });

  it("keeps a figure the sums cannot check only when two readings agree", () => {
    expect(settleSheet(SEP, { ...SEP })).toEqual(SEP);
    expect(settleSheet(SEP, { ...SEP, yield_per_mu: 1.29, wholesale_price: "8000-10000" })).toEqual({ ...SEP, yield_per_mu: null, wholesale_price: null });
    // two readings that both add up but differ settle nothing
    expect(settleSheet(SEP, { ...SEP, exports: 337, closing_stock: 338 })).toBeNull();
  });

  it("stores the forecast year and the price range in 위안/kg", () => {
    expect(reportFromSheet(SEP, NOTICE)).toEqual({
      meeting: "2026-09", published_on: "2026-09-22", source_url: NOTICE.url, forecast_year: 2026, planted_area: 1283, yield_per_mu: 1.28, production: 1645,
      exports: 338, opening_stock: 297, closing_stock: 337, processing: 449, wholesale_price: 9, wholesale_price_high: 10, price_month: null, source: "auto",
    });
    expect(reportFromSheet({ ...SEP, wholesale_price: null }, NOTICE)).toMatchObject({ wholesale_price: null, wholesale_price_high: null });
  });
});
