# Regression log

Run a suite with `bun --env-file=.env.local .claude/hillclimb/run.ts regression/<suite> <variant> --model <model> --reps 1 --max-calls 18`.

- 2026-12-19, garlic-ai-insight (criterion 11 of docs/specs/garlic-ai-insight/spec.md): 10 dates graduated after one answer each, because the user chose one repetition; a single failure later may be chance. Judging the 11 passing texts a second time changed one verdict (2026-06-16, explained), so that date stays open. Model gemini-3.6-flash, no baseline (new feature). It answered 14 of 20 dates (2 HTTP 503, 2 timeouts, 1 HTTP 429, 1 not asked for lack of quota): explained 25/26, same period 19/20, violations 0, 13 of 14 texts shown. gemini-3.8-flash answered 17 of 20: explained 29/30, same period 19/20, violations 0, 15 of 17 shown. Directional: about ±27 points at 14 dates.
