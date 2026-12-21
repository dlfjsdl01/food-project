import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { StorySummary } from "./story-summary";

const story = {
  id: "1",
  title: "해외 원문 제목",
  canonical_url: "https://example.com/article",
  source: "해외 기관",
  published_at: "2026-09-22",
  feed: "vietnam",
  country: "베트남",
  category: "재고",
  stage: "전망",
  status: "published" as const,
  event_name: null,
  summary_status: "ready" as const,
  summary_lines: ["핵심 하나", "핵심 둘", "핵심 셋"],
  numeric_facts: ["2026년 전망 생산량 1645만 톤"],
  translated_excerpt: "자세한 원문 번역",
  market_impact: "국내 시세를 단정하지 않는 해석",
};

it("해외 카드에는 핵심 세 줄을 먼저 보이고 번역·수치·해석은 접어 둔다", () => {
  render(<StorySummary story={story} />);

  expect(screen.getByText("핵심 하나")).toBeVisible();
  expect(screen.getByText("핵심 둘")).toBeVisible();
  expect(screen.getByText("핵심 셋")).toBeVisible();
  expect(screen.getByText("AI 핵심 요약")).toBeVisible();
  const detail = screen.getByText("상세 요약 보기");
  expect(detail.parentElement).not.toHaveAttribute("open");
  expect(screen.getByText("국내 시장 영향 · 서비스 해석")).not.toBeVisible();
  fireEvent.click(detail);
  expect(screen.getByText("국내 시장 영향 · 서비스 해석")).toBeVisible();
  expect(screen.getByText("자세한 원문 번역")).toBeVisible();
});

it("근거가 없는 기사와 관리자 검토 기사를 구분한다", () => {
  const { rerender } = render(<StorySummary story={{ ...story, feed: null, country: "중국", summary_status: "waiting", summary_lines: null }} />);
  expect(screen.getByText(/요약에 필요한 본문/)).toBeVisible();
  rerender(<StorySummary story={{ ...story, summary_status: "edited" }} />);
  expect(screen.getByText("관리자 검토 요약")).toBeVisible();
  rerender(<StorySummary story={{ ...story, country: "한국" }} />);
  expect(screen.queryByText("핵심 하나")).not.toBeInTheDocument();
});
