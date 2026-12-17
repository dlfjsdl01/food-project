// data.go.kr JSON envelope shared by the aT and KAMIS APIs.

type Json = Record<string, unknown>;

/** Items of a data.go.kr JSON response, normalised to a list. Throws on a failure code. */
export function dataGoKrBody(json: unknown): { total: number; items: Json[] } {
  const res = ((json as Json)?.response ?? json) as Json;
  const header = (res?.header ?? {}) as Json;
  const code = String(header.resultCode ?? "");
  if (!/^0+$/.test(code)) {
    throw new Error(`data.go.kr error ${code || "?"}: ${String(header.resultMsg ?? "unknown")}`);
  }
  const body = (res.body ?? {}) as Json;
  const total = Number(body.totalCount ?? 0) || 0;
  const items = body.items as Json | string | undefined;
  if (!items || typeof items !== "object") return { total, items: [] };
  const item = (items as Json).item;
  if (Array.isArray(item)) return { total, items: item as Json[] };
  if (item && typeof item === "object") return { total, items: [item as Json] };
  return { total, items: [] };
}
