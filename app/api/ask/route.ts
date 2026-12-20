import { after } from "next/server";

import { cloudflare } from "@/lib/ask/ai";
import { type Progress, answer, openDesk } from "@/lib/ask/answer";
import { askModel, QUESTION_MAX } from "@/lib/ask/config";
import { isLimit } from "@/lib/ask/limit";
import type { Turn } from "@/lib/ask/plan";
import type { Line } from "@/lib/ask/stream";
import { createClient } from "@/lib/supabase/server";
import { kstParts } from "@/supabase/functions/_shared/kst.ts";

export const maxDuration = 60;
/** Ends before the platform cuts the function off, so that the outcome is still recorded. */
const WORK_MS = 52_000;
const TURNS = 2;
const TURN_MAX = 500;

const refuse = (status: number) => new Response(null, { status });

/** One free question; the reply comes line by line (lib/ask/stream.ts). Nothing here logs the question. */
export async function POST(request: Request) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getClaims();
  if (!auth?.claims) return refuse(401);
  const isAdmin = (auth.claims as { app_metadata?: { role?: string } }).app_metadata?.role === "admin";
  const model = askModel(isAdmin);
  if (!model) return refuse(503);
  const ask = cloudflare(model);
  if (!ask) return refuse(503);

  const body = (await request.json().catch(() => null)) as { question?: unknown; turns?: unknown } | null;
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question || question.length > QUESTION_MAX) return refuse(400);
  const turns = (Array.isArray(body?.turns) ? body.turns : [])
    .filter((t): t is Turn => typeof t?.q === "string" && typeof t?.a === "string")
    .slice(-TURNS)
    .map((t) => ({ q: t.q.slice(0, QUESTION_MAX), a: t.a.slice(0, TURN_MAX) }));

  const { data: begun, error } = await supabase.rpc("ask_begin", { p_question: question });
  if (error) {
    console.error("ask_begin:", error.code);
    return refuse(503);
  }
  const send = (line: Line) => new TextEncoder().encode(`${JSON.stringify(line)}\n`);
  const headers = { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" };
  if (isLimit(begun?.limit)) return new Response(send({ type: "limit", limit: begun.limit }), { headers });
  const id = Number(begun.id);

  const out: { to?: ReadableStreamDefaultController<Uint8Array> } = {};
  const stream = new ReadableStream<Uint8Array>({
    start: (controller) => void (out.to = controller),
    // the reader left; the answer is still finished and kept
    cancel: () => void (out.to = undefined),
  });
  const work = (async () => {
    out.to?.enqueue(send({ type: "id", id }));
    let last: Progress = { type: "stopped", status: "failed" };
    for await (const p of answer(ask, openDesk(supabase), question, turns, kstParts(new Date()).date, AbortSignal.timeout(WORK_MS))) {
      // recorded before it is shown, so that a question asked right after is counted right
      if (p.type === "done" || p.type === "stopped") {
        last = p;
        const { error } = await supabase.rpc("ask_finish", { p_id: id, p_status: last.status, p_answer: last.type === "done" ? last.answer : null, p_model: model });
        if (error) console.error("ask_finish:", error.code);
      }
      out.to?.enqueue(send(p));
    }
    out.to?.close();
  })();
  after(() => work);
  return new Response(stream, { headers });
}
