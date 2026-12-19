// Post-release check of spec.md: 30 days after release, how many free questions
// went without a proper answer. Pass: 20% or less; under 20 questions passes too.
//
//   SUPABASE_URL=... SUPABASE_SECRET_KEY=... bun docs/specs/garlic-ask/check-unanswered.ts
//
// Reads only how each question ended, never the question. The secret key is
// needed because everyone else can read only their own questions.

import { createClient } from "@supabase/supabase-js";

const DAYS = 30;
const LIMIT = 0.2;
const ENOUGH = 20;
const PAGE = 1000;

const { SUPABASE_URL: url, SUPABASE_SECRET_KEY: key } = process.env;
if (!url || !key) throw new Error("SUPABASE_URL과 SUPABASE_SECRET_KEY가 필요합니다.");
const db = createClient(url, key, { auth: { persistSession: false } });

const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
const rows: { status: string; feedback: string | null }[] = [];
for (let from = 0; ; from += PAGE) {
  const { data, error } = await db.from("ask_questions").select("status,feedback").gte("asked_at", since).order("id").range(from, from + PAGE - 1);
  if (error) throw new Error(`질문 기록을 읽지 못했습니다: ${error.message}`);
  rows.push(...data);
  if (data.length < PAGE) break;
}

const count = (of: (r: (typeof rows)[number]) => boolean) => rows.filter(of).length;
// a question the AI never replied to says nothing about what the service can answer
const replied = (r: (typeof rows)[number]) => ["answered", "refused", "plain", "unclear"].includes(r.status);
const total = count(replied);
const missed = count((r) => replied(r) && (r.status === "unclear" || r.status === "plain" || r.feedback === "bad"));
const rate = total ? missed / total : 0;

console.log(`최근 ${DAYS}일의 자유 질문: ${total}건`);
console.log(`- 알아듣지 못함: ${count((r) => r.status === "unclear")}건`);
console.log(`- 문장을 만들지 못함: ${count((r) => r.status === "plain")}건`);
console.log(`- "답이 이상해요"를 받음: ${count((r) => replied(r) && r.feedback === "bad")}건`);
console.log(`- 위 가운데 하나라도 해당: ${missed}건 (${(rate * 100).toFixed(1)}%)`);
console.log(`비율에 넣지 않은 질문(AI가 응답하지 않았거나 하루 사용량이 떨어짐): ${rows.length - total}건`);
if (total < ENOUGH) console.log(`통과: 질문이 ${ENOUGH}건보다 적어 비율로 판단하지 않습니다.`);
else console.log(rate <= LIMIT ? "통과: 20% 이하입니다." : "미달: 20%를 넘었습니다. spec.md의 '못 미치면'을 따릅니다.");
