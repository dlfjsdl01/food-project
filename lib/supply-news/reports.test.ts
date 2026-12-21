import type { SupabaseClient } from "@supabase/supabase-js";
import { expect, it, vi } from "vitest";
import type { Story } from "./model";
import { fromReport, withReportSummaries } from "./reports";

const story: Story = {
  id: "report", title: "중국 마늘 수급 전망", source: "중국 농업농촌부", country: "중국",
  feed: null, category: "재고", status: "published", stage: "전망", event_name: null,
  canonical_url: "https://scs.moa.gov.cn/jcyj/202610/t20261009_6488437.htm", published_at: "2026-09-22",
  summary_status: "waiting",
};
const report = {
  published_on: story.published_at, source_url: story.canonical_url, meeting: "2026-09", forecast_year: 2026,
  production: "1645", exports: 338, opening_stock: 297, closing_stock: "337",
};

it("기존 한글 기사도 현재 수급표를 연결하고 정정과 삭제를 즉시 반영한다", () => {
  expect(fromReport(story, [])).toBe(story);
  const current = fromReport(story, [report]);
  expect(current.title).toBe(story.title);
  expect(current.summary_lines).toEqual(["2026년 예상 생산량 1,645만 톤", "예상 수출량 338만 톤", "연말 예상 재고 337만 톤으로 연초보다 40만 톤 증가"]);
  expect(current.market_impact).toContain("줄어들 수");
  expect(fromReport(story, [{ ...report, exports: 322.5, closing_stock: "280" }]).summary_lines)
    .toEqual(["2026년 예상 생산량 1,645만 톤", "예상 수출량 322.5만 톤", "연말 예상 재고 280만 톤으로 연초보다 17만 톤 감소"]);
  expect(story.summary_lines).toBeUndefined();
});

it("하나의 정확한 공식 원문, 발표일, 세 수치가 모두 있어야 한다", () => {
  for (const rows of [[report,report], [{ ...report, source_url: story.canonical_url + "?other" }],
    [{ ...report, published_on: "2026-10-09" }], [{ ...report, production: null }],
    [{ ...report, closing_stock: "" }], [{ ...report, exports: -2 }]]) {
    expect(fromReport(story, rows)).toBe(story);
  }
  const other = { ...story, canonical_url: "https://scs.moa.gov.cn.example.com/jcyj/x" };
  expect(fromReport(other, [{ ...report, source_url: other.canonical_url }])).toBe(other);
});

it("연말 회의의 다음해 전망, 명시된 전망 연도와 0을 구분한다", () => {
  const future = { ...report, meeting: "2026-12", forecast_year: null, opening_stock: null, exports: 0 };
  expect(fromReport(story, [future])).toMatchObject({ reportYear: 2027, summary_lines:
    ["2027년 예상 생산량 1,645만 톤", "예상 수출량 0만 톤", "연말 예상 재고 337만 톤"] });
  expect(fromReport(story, [{ ...future, forecast_year: 2026 }]).reportYear).toBe(2026);
});

it("관리자 수정본, 준비된 요약, 국내 기사와 취소 기사를 그대로 보존한다", () => {
  for (const s of [{ ...story, summary_status: "edited" as const }, { ...story, country: "한국" },
    { ...story, stage: "취소" }, { ...story, summary_lines: ["원래","요약","보존"] }]) {
    expect(fromReport(s, [report])).toBe(s);
  }
});

it("목록 한 번에 날짜를 묶어 조회하며 출처 조회 오류도 다른 기사를 가리지 않는다", async () => {
  const lookup = vi.fn().mockResolvedValueOnce({ data: [report] }).mockResolvedValueOnce({ error: true });
  const from = vi.fn(() => ({ select: () => ({ in: lookup }) }));
  const db = { from } as unknown as SupabaseClient;
  const stories = [story, { ...story, id: "2", canonical_url: story.canonical_url + "x" }];
  const result = await withReportSummaries(db, stories);
  expect(lookup).toHaveBeenCalledWith("published_on", [story.published_at]);
  expect(result[0].summary_lines).toHaveLength(3);
  expect(result[1]).toBe(stories[1]);
  expect(await withReportSummaries(db, stories)).toBe(stories);
  expect(await withReportSummaries(db, stories, "2026-12-01")).toBe(stories);
  expect(from).toHaveBeenCalledTimes(2);
  expect(from).toHaveBeenCalledWith("china_supply_reports");
});
