import { expect, it } from "vitest";
import { groupStories, periodGroups, type Story } from "./model";
const a: Story = {
  id: "1",
  title: "마늘 계획",
  canonical_url: "https://news.test/a",
  source: "기관",
  published_at: "2026-12-18",
  country: "한국",
  category: "수입",
  stage: "계획",
  feed: null,
  status: "published",
  event_name: "정부 수입 계획",
};
it("같은 사건의 보도만 묶고 낙찰·취소는 나눈다", () => {
  const groups = groupStories([a, { ...a, id: "2", title: "다른 보도", canonical_url: "https://news.test/b" }, {
    ...a,
    stage: "취소",
    canonical_url: "https://news.test/c",
  }]);
  expect(groups).toHaveLength(2);
  expect(groups[0].links).toHaveLength(2);
});
it("일간과 최근 7일의 경계, 미래 및 숨김을 적용한다", () => {
  const rows = [a, { ...a, status: "hidden" as const, canonical_url: "https://news.test/h", event_name: "비공개" }];
  expect(periodGroups(rows, "2026-12-19", 1)).toHaveLength(0);
  expect(periodGroups(rows, "2026-12-24", 7)).toHaveLength(1);
  expect(periodGroups(rows, "2026-12-25", 7)).toHaveLength(0);
  expect(periodGroups(rows, "2026-12-17", 7)).toHaveLength(0);
});

it("수급 브리핑에서 재배·기술 같은 확장 주제를 제외하고 뉴스 목록에는 남긴다", () => {
  const broad = { ...a, id: "broad", title: "마늘 선별 기술", category: "기술", event_name: null, canonical_url: "https://news.test/broad" };
  expect(periodGroups([a, broad], "2026-12-18", 1)).toHaveLength(1);
  expect(groupStories([a, broad])).toHaveLength(2);
  expect(periodGroups([{ ...broad, category: "가격" }], "2026-12-18", 7)).toHaveLength(1);
});
