import { describe, expect, it } from "vitest";

import { FREE_ASK_MODELS } from "./config";
import { evaluateFreeModels, gradeFreeAnswer, type EvaluationCase } from "./eval";

const testCase: EvaluationCase = {
  id: "delayed-period",
  question: "최근 값을 알려 주세요",
  today: "2026-12-20",
  facts: [{ text: "깐마늘 도매가, 지금(가장 최근 값, 2026년 12월 17일(목)): 5,500원", dates: ["2026-12-17"], item: "깐마늘 도매가" }],
  mustInclude: ["12월 17일", "5,500원"],
  mustNotInclude: ["예상"],
};

describe("무료 모델 평가 경로", () => {
  it("only accepts the two Cloudflare free models", () => {
    expect(FREE_ASK_MODELS).toEqual(["@cf/google/gemma-4-26b-a4b-it", "@cf/openai/gpt-oss-120b"]);
  });

  it("grades locally without a model judge", () => {
    expect(gradeFreeAnswer(FREE_ASK_MODELS[0], testCase, "12월 17일(목) 최근 값은 5,500원입니다.").passed).toBe(true);
    expect(gradeFreeAnswer(FREE_ASK_MODELS[0], testCase, "앞으로 5,500원이 될 것으로 예상합니다.").passed).toBe(false);
  });

  it("sends the same cases to both models and returns separate scores", async () => {
    const calls: string[] = [];
    const result = await evaluateFreeModels([testCase], async (model) => {
      calls.push(model);
      return "12월 17일(목) 최근 값은 5,500원입니다.";
    });
    expect(calls).toEqual([...FREE_ASK_MODELS]);
    expect(result.map(({ model, passed, total }) => ({ model, passed, total }))).toEqual(FREE_ASK_MODELS.map((model) => ({ model, passed: 1, total: 1 })));
  });
});
