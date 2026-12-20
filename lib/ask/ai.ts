// Cloudflare Workers AI over its OpenAI-compatible address. This is the only
// file that knows which company answers; another one can take its place here.

import { isFreeAskModel, type FreeAskModel } from "./config";

export type Message = { role: "system" | "user" | "assistant"; content: string };
export type Ask = (messages: Message[], opts: { maxTokens: number; signal?: AbortSignal }) => Promise<string>;

/** Why no reply came. `exhausted`: the free daily use is gone until 00:00 UTC. */
export class AiError extends Error {
  constructor(
    readonly reason: "exhausted" | "unavailable",
    detail: string,
  ) {
    super(detail);
  }
}

const DAILY_USE_GONE = 3036;

/** What each model needs to answer briefly instead of thinking at length. */
const SETTINGS: Record<FreeAskModel, object> = {
  "@cf/google/gemma-4-26b-a4b-it": { chat_template_kwargs: { enable_thinking: false } },
  "@cf/openai/gpt-oss-120b": { reasoning_effort: "low" },
};

export type Usage = { prompt_tokens: number; completion_tokens: number };

/** null when the account is not set up, and free questions stay hidden. */
export function cloudflare(model: string, env: Record<string, string | undefined> = process.env, onUsage?: (u: Usage) => void): Ask | null {
  if (!isFreeAskModel(model)) return null;
  const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_AI_TOKEN: token } = env;
  if (!account || !token) return null;
  return async (messages, { maxTokens, signal }) => {
    const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/v1/chat/completions`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ model, messages, max_completion_tokens: maxTokens, temperature: 0.2, ...SETTINGS[model] }),
      signal,
    });
    const body = (await res.json().catch(() => null)) as { choices?: { message?: { content?: string | null } }[]; errors?: { code?: number }[]; usage?: Usage } | null;
    if (!res.ok) {
      const code = body?.errors?.[0]?.code;
      // the status alone: an error text may quote the question
      throw new AiError(code === DAILY_USE_GONE ? "exhausted" : "unavailable", `Workers AI ${res.status}${code ? ` (${code})` : ""}`);
    }
    if (body?.usage) onUsage?.(body.usage);
    const text = body?.choices?.[0]?.message?.content?.trim();
    if (!text) throw new AiError("unavailable", "Workers AI sent no text");
    return text;
  };
}
