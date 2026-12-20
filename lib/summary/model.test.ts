import { expect, it } from "vitest";
import { digest, factsFor, prompt, validatePicks } from "./model";
import { groupStories, type Story } from "@/lib/supply-news/model";
const sample: Story = {
  id: "1",
  title: "원문 제목",
  canonical_url: "https://sample.test/1",
  source: "기관",
  published_at: "2026-12-17",
  country: "한국",
  category: "수입",
  stage: "계획",
  feed: "press",
  status: "published",
  event_name: null,
};
const rows = groupStories([sample, { ...sample, title: "사내 작성", canonical_url: "https://sample.test/2", feed: null }]);
it("허용된 집계만 보낸다", () => {
  const facts = factsFor(rows);
  expect(facts).toEqual(["한국 · 수입 · 계획 1건"]);
  expect(prompt(facts, 7)).not.toMatch(/sample|원문 제목|사내 작성/);
});
it("허용된 번호만 반영하고 중복·범위 오류·한도 시 기본 요약을 유지한다", () => {
  expect(validatePicks([1, 1], 3)).toBeNull();
  expect(validatePicks([3], 1)).toBeNull();
  expect(validatePicks(["1"], 1)).toBeNull();
  expect(digest(rows, null).ai).toBe(false);
  expect(digest(rows, [0]).ai).toBe(true);
  expect(digest([], null).title).toContain("없습니다");
});
it("orders the briefing by validated choices and keeps human event labels local", () => {
  const many = groupStories([sample, { ...sample, title: "정정사항", stage: "정정", canonical_url: "https://sample.test/3" }]);
  expect(digest(many, [1, 0]).lines[0]).toContain("정정사항");
  expect(digest(many, [0, 1]).lines[0]).toContain("원문 제목");
  expect(prompt(factsFor(many), 7)).not.toContain("정정사항");
});
