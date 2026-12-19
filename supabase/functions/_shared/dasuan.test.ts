import { describe, expect, it } from "vitest";

import { gradePricesForArticle, observationsForArticle, parseArticle, parseListPage, settleYear } from "./dasuan.ts";

// Trimmed copies of the page structure 大蒜网 serves (2026-12), with made-up prices.
const LIST_HTML = `
<section class="ds-list">
  <article class="ds-card"><h2><a href="https://www.cndasuan.com/news/baoxian/articles_93401.html" title="2026年12月17日金乡大蒜最新价格">2026年12月17日金乡大蒜最新价格</a></h2>
    <div class="ds-meta"><time datetime="2026-12-17 10:01">2026-12-17 10:01</time></div></article>
  <article class="ds-card"><h2><a href="https://www.cndasuan.com/news/baoxian/articles_93400.html" title="2026年12月16日苍山大蒜最新价格">2026年12月16日苍山大蒜最新价格</a></h2></article>
  <article class="ds-card"><h2><a href="https://www.cndasuan.com/news/baoxian/articles_93391.html" title="2026年12月17日聊城大蒜最新价格">2026年12月17日聊城大蒜最新价格</a></h2></article>
  <article class="ds-card"><h2><a href="https://www.cndasuan.com/news/baoxian/articles_93390.html" title="2026年12月17日永年蒜薹最新价格">2026年12月17日永年蒜薹最新价格</a></h2></article>
</section>
<nav class="ds-pagination"><a href='https://www.cndasuan.com/news/baoxian/index_2.html'>下一页</a><a href='https://www.cndasuan.com/news/baoxian/index_1613.html'>末页</a></nav>`;

const JINXIANG_HTML = `
<header class="garlic-header"><h1>2026年12月17日金乡大蒜最新价格</h1>
<div class="garlic-meta"><time datetime="2026-12-17 10:01:33">2026-12-17 10:01:33</time></div></header>
<article class="garlic-content">
<p><strong>金乡鱼山大<a href="https://www.cndasuan.com" style="x">蒜</a>市场：</strong></p>   <p> <strong>库内：</strong></p>
<p><a href="https://www.cndasuan.com">蒜</a>米料：1.00-1.25元/斤。</p>
<p>一般混级：1.57-1.67元/斤。</p>
<p><strong>金乡马集：</strong></p><p><strong>库内：</strong></p>
<p>一般混级：1.55-1.65元/斤。</p>
<p><strong>金乡：</strong></p><p><strong>库内：</strong></p>
<p>蒜米料：1.02-1.27元/斤。</p>
<p>一般混级：1.58-1.68元/斤。</p>
<p>大混级：2.30-2.45元/斤。</p>
<p>老<a href="https://www.cndasuan.com">蒜</a>混级：1.40-1.60元/斤。</p>
<p>&nbsp;</p>
<p>交易价格（官网报价）：</p>
<table><tr><td>杂交红蒜</td><td>好混级</td><td>1.98-2.08</td></tr></table>
<p>好混级：9.99-9.99元/斤。</p>
</article>`;

const QIXIAN_HTML = `
<h1>2026年12月16日杞县大蒜最新价格</h1><time datetime="2026-12-16 11:03:32">x</time>
<article class="garlic-content">
<p><strong>杞县苏木：</strong></p><p><strong>库内：</strong></p>
<p>蒜米料：1.00-1.20元/斤。</p><p>一般混级：1.50-1.65元/斤。</p>
<p><strong>杞县晟大物流园：</strong></p><p><strong>库内：</strong></p>
<p>一般混级：1.40-1.60元/斤。</p><p>好混级：1.90-2.10元/斤。</p>
</article>`;

const HUAIYANG_HTML = `
<h1>2026年12月17日淮阳大蒜最新价格</h1>
<article class="garlic-content">
<p><strong>周口淮阳：</strong></p><p><strong>库外：</strong></p>
<p>一般混级：1.70元/斤左右。</p>
</article>`;

describe("大蒜网 list page", () => {
  it("reads article ids, price dates and the tracked region of each title", () => {
    const items = parseListPage(LIST_HTML);
    expect(items).toEqual([
      expect.objectContaining({ id: 93401, priceDate: "2026-12-17", region: "jinxiang" }),
      expect.objectContaining({ id: 93400, priceDate: "2026-12-16", region: "cangshan" }),
      expect.objectContaining({ id: 93391, priceDate: "2026-12-17", region: null }),
      expect.objectContaining({ id: 93390, priceDate: null, region: null }),
    ]);
  });

  it("takes the year from the post time when a title still has the old one", () => {
    const card = (id: number, title: string, time: string) =>
      `<h2><a href="https://www.cndasuan.com/news/baoxian/articles_${id}.html" title="${title}">${title}</a></h2><div class="ds-meta"><time datetime="${time}">${time}</time></div>`;
    const items = parseListPage(
      [card(71552, "2023年2月29日金乡大蒜最新价格", "2024-02-29 09:38"), card(71546, "2023年3月1日金乡大蒜最新价格", "2024-03-01 10:02"), card(71400, "2023年12月9日金乡大蒜最新价格", "2023-12-09 09:04")].join("\n"),
    );
    expect(items.map((i) => i.priceDate)).toEqual(["2024-02-29", "2024-03-01", "2023-12-09"]);
  });
});

describe("the year of a 大蒜网 title", () => {
  it("follows the post time when the title is a year off, also across New Year", () => {
    expect(settleYear("2024-01-14", "2025-01-14")).toBe("2025-01-14");
    expect(settleYear("2025-12-31", "2025-01-01")).toBe("2024-12-31");
    expect(settleYear("2025-01-01", "2025-12-31")).toBe("2026-01-01");
    expect(settleYear("2023-02-29", "2024-03-01")).toBe("2024-02-29");
  });

  it("keeps a title that is a day off, one no year explains, and one without a post time", () => {
    expect(settleYear("2024-04-27", "2024-04-28")).toBe("2024-04-27");
    expect(settleYear("2024-01-03", "2026-12-17")).toBe("2024-01-03");
    expect(settleYear("2024-01-03", null)).toBe("2024-01-03");
    expect(settleYear(null, "2024-01-03")).toBeNull();
  });
});

describe("大蒜网 article", () => {
  it("takes the price date from the title and the post time from the page", () => {
    const article = parseArticle(JINXIANG_HTML);
    expect(article.region).toBe("jinxiang");
    expect(article.priceDate).toBe("2026-12-17");
    expect(article.publishedAt).toBe("2026-12-17T10:01:33+08:00");
  });

  it("stores last year's title under the year it was posted", () => {
    const article = parseArticle(JINXIANG_HTML.replaceAll("2026年12月17日", "2024年1月14日").replaceAll("2026-12-17 10:01:33", "2025-01-14 10:13:00"));
    expect(article.title).toBe("2024年1月14日金乡大蒜最新价格");
    expect(article.priceDate).toBe("2025-01-14");
  });

  it("uses the section named after the region and maps grade names to the five grades", () => {
    const { own } = gradePricesForArticle(parseArticle(JINXIANG_HTML));
    const byGrade = Object.fromEntries(own.map((p) => [p.grade, [p.low, p.high]]));
    expect(byGrade).toEqual({ mill: [1.02, 1.27], ybhj: [1.58, 1.68], ls: [1.4, 1.6] });
    expect(own.every((p) => p.region === "jinxiang" && p.section === "金乡")).toBe(true);
  });

  it("ignores the official table and anything after it", () => {
    const { own } = gradePricesForArticle(parseArticle(JINXIANG_HTML));
    expect(own.find((p) => p.grade === "hhj")).toBeUndefined();
  });

  it("fills sub-market regions from their sections of the 金乡 article", () => {
    const { derived } = gradePricesForArticle(parseArticle(JINXIANG_HTML));
    const pick = (region: string) =>
      Object.fromEntries(derived.filter((p) => p.region === region).map((p) => [p.grade, p.low]));
    expect(pick("jinxiang_yushan")).toEqual({ mill: 1.0, ybhj: 1.57 });
    expect(pick("jinxiang_maji")).toEqual({ ybhj: 1.55 });
  });

  it("falls back to the first market when no section carries the region name", () => {
    const { own } = gradePricesForArticle(parseArticle(QIXIAN_HTML));
    expect(own.map((p) => [p.grade, p.section])).toEqual([
      ["mill", "杞县苏木"],
      ["ybhj", "杞县苏木"],
    ]);
  });

  it("reads a single 'about' price as both ends of the range", () => {
    const { own } = gradePricesForArticle(parseArticle(HUAIYANG_HTML));
    expect(own).toEqual([
      expect.objectContaining({ grade: "ybhj", low: 1.7, high: 1.7, storage: "库外" }),
    ]);
  });

  it("separates storage and ignores conflicting, inverted and shoot quotes", () => {
    const article = parseArticle(JINXIANG_HTML);
    article.lines = [
      "苍山芦柞：", "库内：", "市场货：2.10-2.20元/斤。", "市场货：2.30-2.40元/斤。",
      "库外：", "市场货：2.50元/斤左右。", "红根蒜苗：0.50-0.60元/斤。", "白皮蒜种：2.40元/斤。",
      "新蒜6.5cm：3.00-2.00元/斤。", "一般混级：1.10元/斤。", "交易价格（官网报价）：", "6.5cm：2.10元/斤。",
    ];
    expect(observationsForArticle(article)).toEqual([expect.objectContaining({
      section: "苍山芦柞", storage: "库外", label: "市场货", approximate: true, low: 2.5,
    })]);
  });

  it("keeps diameter and type lines out of the five grades", () => {
    const article = parseArticle(JINXIANG_HTML.replace("<p>交易价格（官网报价）：</p>", "<p>直径：6.0-6.5元/斤。</p><p>红皮蒜：5.0元/斤。</p><p>交易价格（官网报价）：</p>"));
    expect(gradePricesForArticle(article).own.every((p) => !p.rawLine.includes("直径") && !p.rawLine.includes("红皮"))).toBe(true);
    expect(observationsForArticle(article)).toEqual(expect.arrayContaining([
      expect.objectContaining({ kind: "diameter", low: 6, high: 6.5, unit: "元/斤" }),
      expect.objectContaining({ kind: "type", low: 5, high: 5, unit: "元/斤" }),
    ]));
  });
});
