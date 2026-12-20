import { describe, expect, it, vi } from "vitest";
import { articleText, bodyAllowed, newsSummaryPrompt, readArticle, titleFrom, validateNewsSummary } from "./summary";
import { overseasBrief } from "./overseas";
import { groupStories, type Story } from "./model";

const viStory = { title: "Thu hoạch tỏi", url: "https://lyson.quangngai.gov.vn/danh-muc-cot-phai/tin-tuc/kinh-te/mua-toi.html", country: "베트남", feed: "vietnam", attempt: 1 };
const result = { translatedTitle: "마늘 수확", lines: ["마늘을 수확했습니다.", "작황이 좋습니다.", "재배지가 늘었습니다."],
  numbers: ["재배 면적 320ha"], marketImpact: "출하가 늘 수 있습니다.", excerpt: "올해 마늘 농사는 순조롭습니다." };
const text = "Tỏi tại Lý Sơn ".repeat(15) + "320ha";
const header = '<div class="article-content font-size-text clearfix">';
describe("해외 뉴스", () => {
  it("검증한 본문만 추려 다른 기사와 메뉴, 스크립트를 보내지 않는다", () => {
    expect(articleText("MENU" + header + text + '<script>evil</script><div class="clearfix mt-10">junk</article>')).toBe(text);
    expect(articleText(header + text)).toBe("");
    expect(articleText(header + "점검중".repeat(90) + "</article>")).toBe("");
    expect(newsSummaryPrompt("제목", "")[0].content).toContain("하나만");
  });
  it("관리자 링크와 다른 출처로 접속하지 않는다", async () => {
    expect(bodyAllowed(viStory)).toBe(true);
    const spy = vi.spyOn(globalThis, "fetch");
    try {
      for (const row of [{ ...viStory, feed: null }, { ...viStory, url: viStory.url + "?url=x" },
        { ...viStory, url: viStory.url.replace("gov.vn", "gov.vn.evil.test") }, { ...viStory, feed: "china" }]) {
        expect(await readArticle(row)).toBe("");
      }
      expect(spy).not.toHaveBeenCalled();
    } finally { spy.mockRestore(); }
  });
  it("세 줄과 번역, 수치의 근거를 확인한다", () => {
    expect(validateNewsSummary(result, text)).toEqual(result);
    for (const invalid of [{ lines: ["둘", "셋"] }, { excerpt: "" }, { translatedTitle: "Not Korean" },
      { numbers: ["가격 500원"] }, { numbers: ["320%"] }, { marketImpact: "99.9% 하락" }]) {
      expect(validateNewsSummary({ ...result, ...invalid }, text)).toBeNull();
    }
    expect(titleFrom(result, viStory.title)).toBe("마늘 수확");
    expect(titleFrom({ translatedTitle: "시장 200톤" }, viStory.title)).toBeNull();
  });
  it("국내, 과거 및 숨김 자료가 오늘 해외 브리핑에 섞이지 않는다", () => {
    const article: Story = { ...viStory, id: "1", source: "리선", published_at: "2026-12-20", stage: "계획", category: "수확",
      status: "published", canonical_url: viStory.url, translated_title: "마늘 수확", event_name: null };
    const groups = groupStories([article, { ...article, country: "한국", canonical_url: "https://kr.test/a" },
      { ...article, status: "hidden", canonical_url: "https://vn.test/b", stage: "취소" },
      { ...article, published_at: "2026-12-13", canonical_url: "https://vn.test/c" }]);
    const q = { region: "jinxiang_maji", price_date: "2026-12-19", low: 1.4, high: 1.6, storage: "库内", china_articles: { url: "https://www.cndasuan.com/a" } };
    const brief = overseasBrief(groups, "2026-12-20", [q, { ...q, price_date: "2026-12-21" }, { ...q, china_articles: null }]);
    expect(brief.today).toBe(1);
    expect(brief.count).toBe(1);
    expect(brief.stories[0].name).toBe("마늘 수확");
    expect(brief.stories[0].lead.canonical_url).toBe(viStory.url);
    expect(brief.quotes.map(r => r.price)).toEqual(["1.40–1.60"]);
  });
});
