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

  it("reads the same weeks a year before when comparing with last year, far enough back for the oldest baseline", async () => {
    const asked: string[] = [];
    const db = {
      from: (table: string) => {
        const q: unknown = new Proxy(
          {},
          {
            get: (_, key) =>
              key === "then"
                ? (ok: (v: unknown) => void) => ok({ data: [], error: null })
                : (...args: unknown[]) => {
                    if (key === "gte" || key === "lte") asked.push(`${table} ${key} ${args[1]}`);
                    return q;
                  },
          },
        );
        return q;
      },
    } as unknown as SupabaseClient;
    await loadDashboard(db, { date: "2026-12-17", cmp: "y1", ym: null, country: null }, new Date("2026-12-18T00:00:00Z"));
    for (const table of ["china_grade_prices", "at_daily", "at_days", "kamis_daily"]) {
      expect(asked).toContain(`${table} lte 2025-12-17`);
      const from = asked.filter((a) => a.startsWith(`${table} gte 2025`)).map((a) => a.slice(-10));
      // a value 30 days old, a year, and 10 days of slack
      expect(from.some((d) => d <= "2025-11-07")).toBe(true);
    }
    expect(asked).toContain("fx_rates gte 2022-12-14");
    expect(asked).toContain("customs_imports gte 2022-12");
  });
});
