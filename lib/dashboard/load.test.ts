import type { SupabaseClient } from "@supabase/supabase-js";
import { describe, expect, it, vi } from "vitest";

import { loadDashboard } from "./load";

/** A database where every table is empty and the named ones cannot be read. */
function fakeDb(broken: string[]): SupabaseClient {
  const query = (table: string) => {
    const res = broken.includes(table) ? { data: null, error: { message: `no table ${table}` } } : { data: [], error: null };
    const q: unknown = new Proxy({}, { get: (_, key) => (key === "then" ? (ok: (v: unknown) => void) => ok(res) : () => q) });
    return q;
  };
  return { from: query } as unknown as SupabaseClient;
}
const load = (db: SupabaseClient) => loadDashboard(db, { date: "2026-12-17", cmp: "d1", ym: null, country: null }, new Date("2026-12-18T00:00:00Z"));

describe("loading the morning screen", () => {
  it("still loads when the insight and the sheet notices cannot be read", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(load(fakeDb(["insights", "china_supply_notices"]))).resolves.toMatchObject({ insight: null, supplyNotices: [] });
    expect(log).toHaveBeenCalledTimes(2);
    log.mockRestore();
  });

  it("reports a price table it cannot read", async () => {
    await expect(load(fakeDb(["china_grade_prices"]))).rejects.toThrow("no table");
  });
});
