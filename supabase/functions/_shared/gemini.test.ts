import { describe, expect, it } from "vitest";

import { geminiAi } from "./gemini.ts";

const answer = (status: number, body = "{}") => geminiAi("k", async () => new Response(body, { status })).generate({ model: "m", parts: [{ text: "x" }], schema: {}, timeoutMs: 1000 });

describe("Gemini answers", () => {
  it("moves on from a model that rejects the request, is unknown, or has no quota left", async () => {
    expect((await answer(400)).kind).toBe("unavailable");
    expect((await answer(404)).kind).toBe("unavailable");
    expect((await answer(429, "GenerateRequestsPerDayPerProjectPerModel")).kind).toBe("unavailable");
  });

  it("asks again later when the model is busy or its answer is garbled", async () => {
    expect((await answer(503)).kind).toBe("retry");
    expect((await answer(429)).kind).toBe("retry");
    expect((await answer(200, "not json")).kind).toBe("retry");
  });

  it("reports a rejected key as an error", async () => {
    await expect(answer(403)).rejects.toThrow("HTTP 403");
    await expect(answer(400, '{"error":{"details":[{"reason":"API_KEY_INVALID"}]}}')).rejects.toThrow("HTTP 400");
  });
});
