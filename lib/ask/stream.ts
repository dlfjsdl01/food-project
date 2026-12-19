// The lines /api/ask sends, one JSON object to a line, shared by both ends.

import type { Progress } from "./answer";
import type { Limit } from "./limit";

export type Line = Progress | { type: "limit"; limit: Limit } | { type: "id"; id: number };

/** Calls back for each line of a streamed reply as it comes in. */
export async function readLines(body: ReadableStream<Uint8Array>, on: (line: Line) => void): Promise<void> {
  const reader = body.pipeThrough(new TextDecoderStream() as ReadableWritablePair<string, Uint8Array>).getReader();
  let rest = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return;
    const parts = (rest + value).split("\n");
    rest = parts.pop()!;
    for (const p of parts) if (p) on(JSON.parse(p) as Line);
  }
}
