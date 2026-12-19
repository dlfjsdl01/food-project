import { describe, expect, it } from "vitest";

import { type Fact, checkWriting, tidy } from "./write";

const facts: Fact[] = [
  { text: "물어본 때: 2026년 3월 둘째 주, 2026년 3월 9일(월)–3월 15일(일)", dates: ["2026-03-09", "2026-03-15"] },
  { text: "국산 깐마늘 도매가, 2026년 3월 10일(화): 1kg에 5,100원", dates: ["2026-03-10"], item: "국산 깐마늘 도매가" },
  { text: "국산 깐마늘 도매가, 2026년 3월 11일(수): 1kg에 5,300원", dates: ["2026-03-11"], item: "국산 깐마늘 도매가" },
  { text: "국산 깐마늘 도매가, 물어본 때의 평균: 1kg에 5,200원", dates: [], item: "국산 깐마늘 도매가", tag: "avg" },
  { text: "국산 깐마늘 도매가, 지금(2026년 12월 15일(화)): 1kg에 5,460원", dates: ["2026-12-15"], item: "국산 깐마늘 도매가", tag: "now" },
  { text: "지금 값은 물어본 때의 평균보다 5.0% 높음", dates: ["2026-12-15"], item: "국산 깐마늘 도매가", tag: "now", dir: "up" },
  { text: "국산 깐마늘 소매가, 2026년 3월 10일(화): 1kg에 8,800원", dates: ["2026-03-10"], item: "국산 깐마늘 소매가" },
];
const problems = (text: string) => checkWriting(text, facts, "2026-12-18");

describe("what may be shown", () => {
  it.each([
    "3월 둘째 주 국산 깐마늘 도매가는 평균 1kg에 5,200원이었습니다. 지금은 5,460원으로 그때보다 5.0% 높습니다.",
    "올해 3월 10일(화)에는 1kg에 5,100원, 3월 11일(수)에는 5,300원이었습니다.",
    "국산 깐마늘 도매가는 5,100원에서 5,300원으로 올랐습니다.",
    "3월 10일 도매가는 5,100원이고, 소매가는 8,800원이었습니다.",
  ])("passes: %s", (text) => expect(problems(text)).toEqual([]));

  it.each([
    ["a number not in the table", "평균은 5,250원이었습니다."],
    ["a rounded number", "평균은 약 5,000원이었습니다."],
    ["a right number with another unit", "거래량은 5,200톤이었습니다."],
    ["another day's value", "3월 10일(화)에는 5,300원이었습니다."],
    ["a day not in the table", "3월 12일(목)에는 5,300원이었습니다."],
    ["another year's day", "작년 3월 10일에는 5,100원이었습니다."],
    ["a wrong weekday", "3월 10일(수)에는 5,100원이었습니다."],
    ["another item's value", "3월 10일 소매가는 5,100원이었습니다."],
    ["a past value as today's", "지금은 5,200원입니다."],
    ["today's value as the average", "평균은 5,460원이었습니다."],
    ["an item nobody looked up", "창산 값은 5,200원이었습니다."],
    ["the wrong direction of a percentage", "지금은 그때보다 5.0% 낮습니다."],
    ["the wrong direction between two values", "5,300원에서 5,100원으로 올랐습니다."],
    ["the wrong direction with no figure", "지금은 그때보다 낮습니다."],
    ["advice", "평균은 5,200원이었습니다. 지금은 사는 게 유리합니다."],
    ["a forecast", "평균은 5,200원이었습니다. 앞으로 더 오를 것으로 보입니다."],
    ["a made-up cause", "명절 수요 때문에 5,300원으로 올랐습니다."],
    ["profit", "평균은 5,200원이라 이윤이 남습니다."],
    ["a vague multiple", "평균의 두 배로 올랐습니다."],
    ["English", "average는 5,200원이었습니다."],
    ["a claim that there are no rows when there are", "죄송합니다만, 제공된 자료에는 전 해에 관한 내용이 없습니다."],
    ["a claim that only some of the rows are there", "자료에 최근 30일 기간의 값만 나와 있습니다."],
    ["more than four sentences", "그렇습니다. 그렇습니다. 그렇습니다. 그렇습니다. 그렇습니다."],
    ["nothing", " "],
  ])("holds back %s", (_, text) => expect(problems(text)).not.toEqual([]));
});

it("drops the marks a model puts around its text", () => {
  expect(tidy('**평균은 5,200원이었습니다.**\n\n- 지금은 5,460원입니다.')).toBe("평균은 5,200원이었습니다. 지금은 5,460원입니다.");
});

it("drops a table drawn after the sentences, and says a price the way the screen does", () => {
  expect(tidy("평균은 1 kg당 5,200원이었습니다.\n\n| 구분 | 값 |\n| :--- | :--- |\n| 평균 | 5,200원 |")).toBe("평균은 1kg에 5,200원이었습니다.");
});
