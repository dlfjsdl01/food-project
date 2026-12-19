"use server";

import type { Feedback } from "@/lib/ask/types";
import { createClient } from "@/lib/supabase/server";

/** Keeps which button was pressed: with the question it was about, or for a fixed one just its key. */
export async function leaveFeedback(about: { id: number } | { key: string }, feedback: Feedback): Promise<void> {
  if (feedback !== "good" && feedback !== "bad") return;
  const supabase = await createClient();
  const { error } =
    "id" in about
      ? await supabase.from("ask_questions").update({ feedback }).eq("id", Number(about.id))
      : await supabase.from("ask_fixed_feedback").insert({ question_key: String(about.key), feedback });
  if (error) console.error("ask feedback:", error.code);
}
