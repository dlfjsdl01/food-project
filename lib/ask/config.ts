// Choices about free questions that both the server and the screen read.

/** Only these Workers AI models may answer or be used by the local eval. */
export const FREE_ASK_MODELS = ["@cf/google/gemma-4-26b-a4b-it", "@cf/openai/gpt-oss-120b"] as const;
export type FreeAskModel = (typeof FREE_ASK_MODELS)[number];

export const isFreeAskModel = (value: unknown): value is FreeAskModel => FREE_ASK_MODELS.includes(value as FreeAskModel);

/**
 * Deliberately null until the free-model evaluation is accepted. An admin-only
 * pilot can be enabled explicitly with GARLIC_ASK_PILOT=1 and a model from the
 * allow-list; no other provider or model is a valid fallback.
 */
export const ASK_MODEL: FreeAskModel | null = null;
export const ASK_PILOT_ENV = "GARLIC_ASK_PILOT";
export const ASK_PILOT_MODEL_ENV = "GARLIC_ASK_PILOT_MODEL";

export function askModel(isAdmin: boolean, env: Record<string, string | undefined> = process.env): FreeAskModel | null {
  if (!isAdmin) return null;
  if (ASK_MODEL) return ASK_MODEL;
  if (env[ASK_PILOT_ENV] !== "1") return null;
  const model = env[ASK_PILOT_MODEL_ENV];
  return isFreeAskModel(model) ? model : null;
}

export const FREE_ASK = ASK_MODEL !== null;

export const QUESTION_MAX = 200;
export const HISTORY_SHOWN = 20;
/** Same as the limit in the ask_begin() migration. */
export const DAILY_PER_PERSON = 30;
/** The wait after which a question counts as unanswered. */
export const ANSWER_TIMEOUT_MS = 60_000;

/** Spacing does not make a different question. */
export const sameQuestion = (a: string, b: string) => a.replace(/\s/g, "") === b.replace(/\s/g, "");
