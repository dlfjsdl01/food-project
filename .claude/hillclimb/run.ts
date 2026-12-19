// Runs an eval: `bun .claude/hillclimb/run.ts <eval folder> <variant> --model <m> [--reps 2] [--ids a,b] [--max-calls 18] [--workers 3]`
// Each (case, rep) is written as it finishes; a rerun fills only what is missing.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const args = process.argv.slice(2);
const opt = (name: string, fallback: string) => (args.includes(`--${name}`) ? args[args.indexOf(`--${name}`) + 1] : fallback);
const [suite, variant] = args;
const dir = join(import.meta.dir, suite);
const out = join(dir, variant);
const model = opt("model", "");
const reps = Number(opt("reps", "2"));
const ids = opt("ids", "").split(",").filter(Boolean);
let callsLeft = Number(opt("max-calls", "18"));

type Case = { id: string; tags: string[] };
const { run, grade } = (await import(join(dir, "grader.ts"))) as {
  run(c: Case, model: string): Promise<{ error?: string; output?: unknown; trace: unknown }>;
  grade(c: Case, output: unknown): Promise<{ grade: Record<string, number>; detail: unknown }>;
};

mkdirSync(join(out, "traces"), { recursive: true });
const results = join(out, "results.jsonl");
const lines = (path: string) => (existsSync(path) ? readFileSync(path, "utf8").split("\n").filter(Boolean) : []);
const done = new Set(lines(results).map((l) => JSON.parse(l)).map((r) => `${r.prompt_id}#${r.rep}`));
const cases = lines(join(dir, "cases.jsonl")).map((l) => JSON.parse(l) as Case).filter((c) => !ids.length || ids.includes(c.id));
const todo = Array.from({ length: reps }, (_, rep) => cases.map((c) => ({ c, rep }))).flat().filter(({ c, rep }) => !done.has(`${c.id}#${rep}`));

async function worker() {
  for (let job = todo.shift(); job; job = todo.shift()) {
    const { c, rep } = job;
    const trace = join(out, "traces", `${c.id}_rep${rep}.json`);
    const t0 = Date.now();
    // An answer whose judge failed is graded again without another call to the model.
    const saved = existsSync(trace) ? (JSON.parse(readFileSync(trace, "utf8")) as Awaited<ReturnType<typeof run>>) : null;
    if (!saved && callsLeft-- <= 0) continue;
    const r = saved ?? (await run(c, model));
    const base = { prompt_id: c.id, rep, tags: c.tags, model, seconds: Math.round((Date.now() - t0) / 1000) };
    if (r.error) {
      appendFileSync(join(out, "errors.jsonl"), JSON.stringify({ ...base, error: r.error }) + "\n");
      console.log(c.id, rep, "error", r.error);
      continue;
    }
    if (!saved) writeFileSync(trace, JSON.stringify({ ...base, ...r }, null, 1));
    const g = await grade(c, r.output).catch((e) => ({ failed: String(e) }));
    if ("failed" in g) {
      appendFileSync(join(out, "errors.jsonl"), JSON.stringify({ ...base, error: g.failed }) + "\n");
      console.log(c.id, rep, g.failed);
      continue;
    }
    writeFileSync(trace, JSON.stringify({ ...base, ...r, detail: g.detail }, null, 1));
    appendFileSync(results, JSON.stringify({ ...base, status: "ok", usage: null, grade: g.grade }) + "\n");
    console.log(c.id, rep, JSON.stringify(g.grade));
  }
}
await Promise.all(Array.from({ length: Number(opt("workers", "3")) }, worker));

const rows = lines(results).map((l) => JSON.parse(l));
const names = [...new Set(rows.flatMap((r) => Object.keys(r.grade)))];
const sum = Object.fromEntries(names.map((n) => [n, rows.reduce((s, r) => s + (r.grade[n] ?? 0), 0)]));
console.log(`${rows.length} answers`, sum);
