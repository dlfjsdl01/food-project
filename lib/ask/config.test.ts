import { describe, expect, it } from "vitest";

import { askModel, isFreeAskModel } from "./config";

describe("자유 질문 시범 사용 조건", () => {
  const env = (pilot: string, model: string) => ({ GARLIC_ASK_PILOT: pilot, GARLIC_ASK_PILOT_MODEL: model });

  it("requires an admin and the explicit pilot flag", () => {
    const e = env("1", "@cf/google/gemma-4-26b-a4b-it");
    expect(askModel(false, e)).toBeNull();
    expect(askModel(true, { ...e, GARLIC_ASK_PILOT: "0" })).toBeNull();
    expect(askModel(true, e)).toBe("@cf/google/gemma-4-26b-a4b-it");
  });

  it("rejects every model outside the free allow-list", () => {
    expect(askModel(true, env("1", "gpt-4o"))).toBeNull();
    expect(isFreeAskModel("gpt-4o")).toBe(false);
  });
});
