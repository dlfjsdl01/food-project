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
    expect(categoryFor("마늘 품종과 병해충 연구")).toBe("병해충");
  });
  it("HTTPS 원문만 허용한다", () => {
    for (const v of ["javascript:alert(1)", "https://id:pw@news.test/", "http://example.com", "//evil.com/path"]) {
      expect(canonicalUrl(v)).toBe("");
    }
  });
});

it("농촌진흥청 고정 목록은 제목의 마늘과 숫자 dataNo만 사용해 안전한 원문을 만든다", () => {
  const html = `<li class="structured-item"><a href="/board/board.do?boardId=farmprmninfo&amp;dataNo=100000811087&amp;mode=updateCnt"><div class="card-body"><div class="c-text"><p class="c-tit"><span class="span">‘마늘’ 파종부터 수확까지 기계가 척척</span></p><p class="c-txt">설명은 저장하지 않는다.</p><p class="c-date">2026-06-11</p></div></div></a></li>`;
  expect(parseNewsPage(html, feeds[6], "2026-12-20")).toEqual([
    expect.objectContaining({
      title: "‘마늘’ 파종부터 수확까지 기계가 척척",
      canonical_url: "https://www.rda.go.kr/board/board.do?dataNo=100000811087&mode=view&prgId=day_farmprmninfoEntry",
      category: "기술",
    }),
  ]);
  expect(parseNewsPage(html.replace("마늘", "양파"), feeds[6], "2026-12-20")).toEqual([]);
});

it("농축유통신문은 KST 게시일과 허용된 HTTPS 기사 경로만 저장하고 본문은 버린다", () => {
  const html = `<item><title>잦은 비·일조 부족에 월동작물·시설딸기 ‘비상’</title><link>http://www.amnews.co.kr/news/articleView.html?idxno=76253</link><description><![CDATA[마늘·양파 주산지에서는 잎끝마름 현상]]></description><pubDate>2026-12-17 15:34:07</pubDate></item>`;
  const rows = parseNewsPage(html, feeds[8], "2026-12-20");
  expect(rows[0]).toEqual(expect.objectContaining({
    published_at: "2026-12-17",
    canonical_url: "https://www.amnews.co.kr/news/articleView.html?idxno=76253",
    category: "날씨",
  }));
  expect(JSON.stringify(rows)).not.toContain("잎끝마름");
  const withForeignHost = html + html.replace("www.amnews.co.kr/news/articleView.html", "evil.test/news/articleView.html");
  expect(parseNewsPage(withForeignHost, feeds[8], "2026-12-20")).toHaveLength(1);
});

it("지역 판로와 축제는 살리고 할인 광고와 조리 재료 나열은 제외한다", () => {
  const item = (n: number, title: string, description = "") =>
    `<item><title>${title}</title><link>http://www.amnews.co.kr/news/articleView.html?idxno=${n}</link><pubDate>2026-12-17 15:34:07</pubDate><description>${description}</description></item>`;
  const results = parseNewsPage([
    item(1, "충북농업기술원 개발 통통 마늘, 백화점 판매 확대"),
    item(2, "지역 마늘 축제 판매장 개장"),
    item(3, "마늘 할인 판매 특가"),
    item(4, "겨울 식단", "재료: 양파, 다진 마늘 1큰술"),
    item(5, "마늘 수입 물량 발표", "신품종과 병해충도 논의"),
    item(6, "깐마늘 할인 판매", "마늘 행사"),
  ].join(""), feeds[8], "2026-12-20");
  expect(results.map((r) => r.category)).toEqual(["지역산업", "축제", "수입"]);
  expect(results.every((r) => r.stage === "보도")).toBe(true);
  expect(() => parseNewsPage("<rss>" + item(7, "마늘"), feeds[8], "2026-12-20")).toThrow();
});

it("농축유통신문 기사 주소를 고정하고 사용자 정보, 다른 포트와 중복 기사 번호를 거부한다", () => {
  const item = (link: string) =>
    `<item><title>마늘 월동</title><link>${link}</link><pubDate>2026-12-17 15:34:07</pubDate></item>`;
  const base = "http://www.amnews.co.kr/news/articleView.html?idxno=";
  const rows = parseNewsPage([
    base + "12&amp;utm_source=test",
    base.replace("www", "a:b@www") + "13",
    base.replace(".kr/", ".kr:8900/") + "14",
    base + "15&amp;idxno=16",
    base.replace("http:", "ftp:") + "17",
  ].map(item).join(""), feeds[8], "2026-12-20");
  expect(rows.map(r => r.canonical_url)).toEqual(["https://www.amnews.co.kr/news/articleView.html?idxno=12"]);
});

it.each([
  ["한지형 마늘 월동 준비", "재배"], ["마늘 신품종 보급", "품종"], ["마늘 잎마름병 방제", "병해충"],
  ["깐마늘 자동화", "기술"], ["마늘칩 가공 시제품", "가공"], ["마늘 소비 촉진", "소비"],
  ["마늘 항산화 연구", "건강 연구"], ["마늘 축제", "축제"], ["마늘 판로 확대", "지역산업"],
])("%s 기사를 %s 주제로 분류한다", (title, expected) => {
  expect(categoryFor(title)).toBe(expected);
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
