import { describe, expect, it } from "vitest";
import { canonicalUrl, categoryFor, feeds, parseNewsPage, stageFor } from "./news.ts";

describe("공개 소식", () => {
  it("RSS 본문에서 마늘을 찾고 본문과 광고 파라미터를 버린다", () => {
    const item = (link: string, subject = "마늘") =>
      `<item><title>우박 피해 조사</title><link>${link}</link><content:encoded><![CDATA[<p>${subject} 재배지 비공개 세부사항</p>]]></content:encoded><pubDate>Sun, 06 Dec 2026 17:00:00 GMT</pubDate></item>`;
    const result = parseNewsPage(
      item("/a") + item("/a?utm_source=x") + item("/b", "양파") + item("https://bad.test/x"),
      feeds[0],
      "2026-12-20",
    );
    expect(result).toEqual([expect.objectContaining({ category: "날씨", published_at: "2026-12-07", stage: "조사" })]);
    expect(JSON.stringify(result)).not.toContain("세부사항");
  });
  it("중국·베트남의 산지별 목록 날짜를 읽는다", () => {
    expect(
      parseNewsPage(
        '<li><a href="./t.htm" title="中国大蒜年度供需平衡表">게시물</a><span>2026-09-22</span></li>',
        feeds[4],
        "2026-12-20",
      )[0].stage,
    ).toBe("전망");
    expect(parseNewsPage('<a href="/kinh-te/a.html">Thu hoạch tỏi</a> 15/05/2026', feeds[5], "2026-12-20")[0].category).toBe("수확");
  });
  it("유효한 0건과 응답 구조 변경을 구분한다", () => {
    expect(parseNewsPage('<tr><td><a href="/a">양파 입찰</a></td><td>2026.12.17</td></tr>', feeds[3], "2026-12-20")).toEqual([]);
    expect(() => parseNewsPage("점검 중", feeds[0], "2026-12-20")).toThrow();
    expect(stageFor("마늘 입찰 취소")).toBe("취소");
    expect(categoryFor("깐마늘 도매가")).toBe("가격");
  });
  it("HTTPS 원문만 허용한다", () => {
    for (const v of ["javascript:alert(1)", "https://id:pw@news.test/", "http://example.com", "//evil.com/path"]) {
      expect(canonicalUrl(v)).toBe("");
    }
  });
});

it("reads the original date and tender URL from aT's table", () => {
  const rows = parseNewsPage(
    "<tr><td><a href='view.action?articleId=11'><span>마늘 입찰 공고</span></a></td><td>Wed Nov 04 11:36:20 KST 2026</td></tr>",
    feeds[3],
    "2026-12-20",
  );
  expect(rows).toEqual([
    expect.objectContaining({
      published_at: "2026-11-04",
      stage: "입찰",
      canonical_url: "https://www.at.or.kr/article/apko363300/view.action?articleId=11",
    }),
  ]);
});
it("rejects tourism and truncated responses", () => {
  expect(parseNewsPage('<a href="/kinh-te/a.html">Quảng bá du lịch tỏi</a>12/01/2026', feeds[5], "2026-12-20")).toEqual([]);
  expect(() =>
    parseNewsPage(
      "<rss><item><title>마늘</title><link>https://www.mafra.go.kr/a</link><pubDate>2026-01-01</pubDate></item>",
      feeds[0],
      "2026-12-20",
    )
  ).toThrow();
});
