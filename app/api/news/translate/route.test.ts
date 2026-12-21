// @vitest-environment node
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { POST } from "./route";

const { ask, rpc } = vi.hoisted(() => ({ ask: vi.fn(), rpc: vi.fn() }));
vi.mock("@supabase/supabase-js", () => ({ createClient: () => ({ rpc }) }));
vi.mock("@/lib/supabase/env", () => ({ supabaseEnv: () => ({}) }));
vi.mock("@/lib/ask/ai", () => ({ cloudflare: () => ask, AiError: class extends Error {} }));

function translate() {
  return POST(new Request("https://example.test/api/news/translate", {
    method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ ticket: "00000000-0000-4000-8000-000000000001" }),
  }));
}

const article = { receipt: "test", title: "마늘 수확", attempt: 1, country: "중국", feed: null, url: null };

beforeEach(() => {
  vi.stubEnv("GARLIC_NEWS_AI", "1");
  vi.stubGlobal("fetch", vi.fn());
  rpc.mockResolvedValue({ data: true });
});
afterEach(() => {
  vi.resetAllMocks();
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

it("예약이 거절되면 기사와 AI를 요청하지 않는다", async () => {
  rpc.mockResolvedValueOnce({ data: null });
  expect((await translate()).status).toBe(403);
  expect(fetch).not.toHaveBeenCalled();
  expect(ask).not.toHaveBeenCalled();
});

it("한글 제목만 있으면 외부 요청 없이 끝낸다", async () => {
  rpc.mockResolvedValueOnce({ data: article });
  expect((await translate()).status).toBe(204);
  expect(fetch).not.toHaveBeenCalled();
  expect(ask).not.toHaveBeenCalled();
  expect(rpc).toHaveBeenLastCalledWith("finish_news_translation", {
    p_receipt: "test", p_state: "title_only", p_result: null,
  });
});

it("허용된 본문을 한 번만 요약하고 기존 한글 제목을 지킨다", async () => {
  const url = "https://lyson.quangngai.gov.vn/danh-muc-cot-phai/tin-tuc/kinh-te/mua-toi.html";
  rpc.mockResolvedValueOnce({ data: { ...article, feed: "vietnam", country: "베트남", url } });
  const html = '<div class="article-content font-size-text clearfix">' + "Tỏi tại Lý Sơn ".repeat(15) + "</article>";
  vi.mocked(fetch).mockResolvedValueOnce(new Response(html, { headers: { "content-type": "text/html" } }));
  const lines = ["마늘을 수확했습니다.", "작황이 좋습니다.", "재배지가 늘었습니다."];
  ask.mockResolvedValueOnce(JSON.stringify({
    translatedTitle: "바뀐 한글 제목", lines, marketImpact: "출하가 늘 수 있습니다.", excerpt: "올해 농사는 순조롭습니다.",
  }));
  expect((await translate()).status).toBe(204);
  expect(ask).toHaveBeenCalledTimes(1);
  expect(rpc).toHaveBeenLastCalledWith("finish_news_translation", {
    p_receipt: "test", p_state: "ready", p_result: expect.objectContaining({ translatedTitle: null, lines }),
  });
});
