import { describe, expect, it } from "vitest";

import { isWebUrl, parseSupply, priceMonthOf, type SupplyValues } from "./parse";

const filled: SupplyValues = {
  meeting: "2026-12",
  published_on: "2026-12-16",
  source_url: "https://scs.moa.gov.cn/jcyj/202612/t20261216_6491022.htm",
  planted_area: "1,285",
  yield_per_mu: "1.28",
  production: "1,645",
  exports: "341",
  opening_stock: "297",
  closing_stock: "332",
  processing: "452",
  wholesale_price: "8.61",
};

describe("supply sheet input", () => {
  it("reads numbers typed with thousands separators and reports the price of the month before the meeting", () => {
    const { row, errors } = parseSupply(filled);
    expect(errors).toEqual({});
    expect(row).toMatchObject({ meeting: "2026-12", price_month: "2026-11", planted_area: 1285, production: 1645, wholesale_price: 8.61 });
    expect(priceMonthOf("2027-01")).toBe("2026-12");
  });

  it("leaves blank numbers empty instead of zero", () => {
    expect(parseSupply({ ...filled, processing: " " }).row?.processing).toBeNull();
  });

  it("takes the sheet's price range, and works out which year the newest forecast is for", () => {
    for (const typed of ["9-10", "9 – 10", "9~10"])
      expect(parseSupply({ ...filled, wholesale_price: typed }).row).toMatchObject({ wholesale_price: 9, wholesale_price_high: 10, price_month: null, forecast_year: 2027 });
    expect(parseSupply({ ...filled, meeting: "2026-09" }).row).toMatchObject({ wholesale_price: 8.61, wholesale_price_high: null, forecast_year: 2026 });
    expect(parseSupply({ ...filled, wholesale_price: "10-9" }).errors.wholesale_price).toBeDefined();
  });

  it("refuses links that are not web pages, missing dates, and words in number boxes", () => {
    const { row, errors } = parseSupply({ ...filled, source_url: "javascript:alert(1)", published_on: "", exports: "많음" });
    expect(row).toBeNull();
    expect(Object.keys(errors).sort()).toEqual(["exports", "published_on", "source_url"]);
    expect(isWebUrl("http://example.com/a")).toBe(true);
    expect(isWebUrl("data:text/html,hi")).toBe(false);
  });

  it("refuses a day that is not on the calendar", () => {
    expect(parseSupply({ ...filled, published_on: "2026-02-30" }).errors.published_on).toBe("발표일을 입력하세요.");
  });

  it("rejects malformed thousands separators and keeps decimal precision", () => {
    for (const raw of ["1,5", "0,005", "1e6", "0x12", "1,25.5"]) {
      expect(parseSupply({ ...filled, production: raw }).errors.production).toBeDefined();
    }
    expect(parseSupply({ ...filled, wholesale_price: "1,100.25~1,200.725" }).row)
      .toMatchObject({ wholesale_price: 1100.25, wholesale_price_high: 1200.725 });
    expect(parseSupply({ ...filled, production: "1,,285" }).errors.production).toBeDefined();
    expect(parseSupply({ ...filled, production: "12,85" }).errors.production).toBeDefined();
    expect(parseSupply({ ...filled, yield_per_mu: "1.2875" }).row?.yield_per_mu).toBe(1.2875);
    expect(parseSupply({ ...filled, wholesale_price: "8,61" }).errors.wholesale_price).toBeDefined();
  });

  it("needs at least one number", () => {
    const blank = Object.fromEntries(Object.entries(filled).map(([k, v]) => [k, ["meeting", "published_on"].includes(k) ? v : ""])) as SupplyValues;
    expect(parseSupply(blank).errors.production).toBe("숫자를 하나 이상 입력하세요.");
  });
});
