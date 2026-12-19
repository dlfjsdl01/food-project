// Choices about free questions that both the server and the screen read.

/**
 * The Workers AI model that answers free questions, or null to leave them out:
 * the screen then offers only the fixed questions. Set by the eval in
 * .claude/hillclimb/garlic-ask (docs/specs/garlic-ask/spec.md, criterion 39).
 */
export const ASK_MODEL: string | null = null;
export const FREE_ASK = ASK_MODEL !== null;

export const QUESTION_MAX = 200;
export const HISTORY_SHOWN = 20;
/** Same as the limit in the ask_begin() migration. */
export const DAILY_PER_PERSON = 30;
/** The wait after which a question counts as unanswered. */
export const ANSWER_TIMEOUT_MS = 60_000;

/** Spacing does not make a different question. */
export const sameQuestion = (a: string, b: string) => a.replace(/\s/g, "") === b.replace(/\s/g, "");
