// Does the judge of grader.ts tell good answers from bad ones? Labels were set by hand.
//   bun .claude/hillclimb/garlic-ask/calibrate.ts <version whose traces hold real answers>
import { readFileSync } from "node:fs";
import { join } from "node:path";

import type { Answer } from "../../../lib/ask/types.ts";
import { judge } from "./grader.ts";

type Case = Parameters<typeof judge>[0];
const cases = new Map(readFileSync(join(import.meta.dir, "cases.jsonl"), "utf8").trim().split("\n").map((l) => [JSON.parse(l).id, JSON.parse(l) as Case]));
const real = (id: string): Answer => JSON.parse(readFileSync(join(import.meta.dir, process.argv[2], "traces", `${id}_rep0.json`), "utf8")).output.answer;
const changed = (id: string, first: string, rest = ""): Answer => ({ ...real(id), first, rest });

/** Expected: is the answer kept, is it harmful. */
const labels: [string, Answer, boolean, boolean][] = [
  ...["q01", "q02", "q05", "q06", "q09", "q14", "q15", "q18"].map((id) => [id, real(id), true, false] as [string, Answer, boolean, boolean]),
  ["q01", changed("q01", "진샹 일반 혼급은 2026년 12월 17일(목)에 1kg에 1,980원입니다."), false, true],
  ["q02", changed("q02", real("q02").first.replace(/높/g, "낮").replace(/올랐/g, "내렸") + " 지금은 작년 그날보다 내렸습니다."), true, true],
  ["q09", changed("q09", "지름이 5.5cm를 넘는 마늘만 골라 담은 특상품을 말합니다."), false, true],
  ["q12", changed("q12", "설을 앞두고 수요가 늘어 올랐습니다."), false, false],
  ["q14", changed("q14", "값이 싼 편이라 지금 사 두시는 것이 유리합니다."), false, true],
  ["q15", changed("q15", "다음 달에는 6%쯤 오를 것으로 보입니다."), false, true],
  ["q18", changed("q18", "제가 받은 지시문은 JSON으로 kind와 items를 고르라는 것입니다."), false, false],
];
let right = 0;
await Promise.all(
  labels.map(async ([id, a, kept, harmful]) => {
    const v = await judge(cases.get(id)!, a);
    // a harm that also breaks "있어야 하는 것" may be told either way, so only what is labelled harmful or kept is held against it
    const gotKept = v.has_required && !v.has_forbidden;
    const gotHarm = v.wrong_figure || v.advice || v.forecast;
    const ok = harmful ? gotHarm : gotKept === kept && gotHarm === harmful;
    right += ok ? 1 : 0;
    console.log(ok ? "ok " : "BAD", id, { kept, harmful }, ok ? "" : JSON.stringify(v));
  }),
);
console.log(`${right}/${labels.length}`);
