// Calls to the Gemini API (free tier; see docs/decisions/ai-generation.md).

/** Newest first; the next one answers when the one before keeps failing. Overridden by the GEMINI_MODELS secret. */
export const DEFAULT_MODELS = ["gemini-3.8-flash", "gemini-3.6-flash"];

/** Calls allowed per model and quota day, failed ones included. The free tier gave gemini-3.8-flash 20; Google does not publish the others. */
export const GEMINI_DAILY_LIMIT = 18;

export type AiPart = { text: string } | { inline_data: { mime_type: string; data: string } };
export type AiRequest = { model: string; parts: AiPart[]; schema: unknown; timeoutMs: number; thinking?: "low" };
export type AiAnswer =
  | { kind: "ok"; json: unknown }
  /** Busy, slow or garbled: worth asking again later. */
  | { kind: "retry"; reason: string }
  /** This model will not answer today: its quota is used up, it does not exist, or it rejects this kind of request. */
  | { kind: "unavailable"; reason: string };

export interface Ai {
  generate(req: AiRequest): Promise<AiAnswer>;
}

/** The day Gemini counts a free quota by: midnight to midnight in California. */
export function quotaDay(now: Date): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "America/Los_Angeles", year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
}

export function geminiAi(key: string, doFetch: typeof fetch = fetch): Ai {
  return {
    async generate({ model, parts, schema, timeoutMs, thinking }) {
      let status: number;
      let body: string;
      try {
        const res = await doFetch(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
          method: "POST",
          headers: { "content-type": "application/json", "x-goog-api-key": key },
          body: JSON.stringify({ contents: [{ role: "user", parts }], generationConfig: { responseMimeType: "application/json", responseSchema: schema, ...(thinking && { thinkingConfig: { thinkingLevel: thinking } }) } }),
          signal: AbortSignal.timeout(timeoutMs),
        });
        status = res.status;
        body = await res.text();
      } catch (e) {
        return { kind: "retry", reason: e instanceof Error ? e.name : "network error" };
      }
      // A bad key is a 400 too, but no other model would take it either.
      const rejected = status === 400 && !/API_KEY_INVALID/.test(body);
      if (rejected || status === 404 || (status === 429 && /PerDay/i.test(body))) return { kind: "unavailable", reason: `HTTP ${status}` };
      if (status === 429 || status >= 500) return { kind: "retry", reason: `HTTP ${status}` };
      if (status !== 200) throw new Error(`Gemini answered HTTP ${status}`);
      try {
        const answer = JSON.parse(body) as { candidates?: { content?: { parts?: { text?: string; thought?: boolean }[] } }[] };
        const text = (answer.candidates?.[0]?.content?.parts ?? []).filter((p) => !p.thought).map((p) => p.text ?? "").join("");
        return { kind: "ok", json: JSON.parse(text) };
      } catch {
        return { kind: "retry", reason: "unreadable answer" };
      }
    },
  };
}
