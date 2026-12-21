import { expect, it } from "vitest";
import { marketUrl, parseMarketPage, readMarketDay } from "./at_public";

const date = "2026-12-19";
const row = (item: string) => "<tr>" + [date, "조미채소류", "마늘", item, "산지", "경매", "계통출하",
  "시장", "법인", "1kg", "10", "10", "8,000"].map((s) => "<td>" + s + "</td>").join("") + "</tr>";
const table = '<input id="startDate" value="' + date + '"><input id="endDate" value="' + date +
  '"><input id="largeCdBefore" value="12"><input id="midCdBefore" value="09">' +
  '총 <strong class="blue_txt">2</strong> 건<table><caption>noticeTable</caption>' +
  row("깐마늘 대서") + row("마늘쫑(수입)") + "</table>";

it("keeps public settlement rows separate and drops garlic shoots", async () => {
  const result = await readMarketDay(date, async (url) => {
    expect(url).toEqual(marketUrl(date, 1));
    return table;
  });
  expect(result).toMatchObject({ trade_date: date, markets: 1, published: 2 });
  expect(result.observations).toHaveLength(1);
  expect(result.observations[0][12]).toBe("8,000");
});

it("rejects mismatched dates, incomplete and overlapping pages", async () => {
  expect(() => parseMarketPage(table, "2026-12-20", 1)).toThrow();
  expect(() => parseMarketPage(table.replace(">2<", ">3<"), date, 1)).toThrow();
  await expect(readMarketDay(date, async () => table.replace("마늘쫑(수입)", "깐마늘 대서"))).rejects.toThrow();
});
