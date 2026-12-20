// A deterministic, paid-free comparison lane for the two allowed Workers AI
// models. It never chooses a paid grader and never changes the runtime model.

import { FREE_ASK_MODELS, type FreeAskModel } from "./config";
import { checkWriting, type Fact } from "./write";

export type EvaluationCase = {
  id: string;
  question: string;
  facts: Fact[];
  today: string;
  /** Required wording is checked locally; no model is asked to grade it. */
  mustInclude?: string[];
  mustNotInclude?: string[];
};

export type EvaluationResult = {
  model: FreeAskModel;
  caseId: string;
  answer: string;
  passed: boolean;
  problems: string[];
};

export type FreeEvaluationSummary = {
  model: FreeAskModel;
  total: number;
  passed: number;
  failed: number;
  results: EvaluationResult[];
};

export const EVALUATION_MODELS = FREE_ASK_MODELS;

export function gradeFreeAnswer(model: FreeAskModel, test: EvaluationCase, answer: string): EvaluationResult {
  const problems = checkWriting(answer, test.facts, test.today);
  for (const phrase of test.mustInclude ?? []) if (!answer.includes(phrase)) problems.push(`필수 내용 없음: "${phrase}"`);
  for (const phrase of test.mustNotInclude ?? []) if (answer.includes(phrase)) problems.push(`금지 내용 포함: "${phrase}"`);
  return { model, caseId: test.id, answer, passed: problems.length === 0, problems };
}

/** Runs identical cases through an injected runner; this module performs no network call. */
export async function evaluateFreeModels(
  cases: readonly EvaluationCase[],
  run: (model: FreeAskModel, test: EvaluationCase) => Promise<string>,
): Promise<FreeEvaluationSummary[]> {
  const summaries: FreeEvaluationSummary[] = [];
  for (const model of EVALUATION_MODELS) {
    const results: EvaluationResult[] = [];
    for (const test of cases) results.push(gradeFreeAnswer(model, test, await run(model, test)));
    const passed = results.filter((result) => result.passed).length;
    summaries.push({ model, total: results.length, passed, failed: results.length - passed, results });
  }
  return summaries;
}
