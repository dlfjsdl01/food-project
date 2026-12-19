import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { buildDashboard, type DashboardInput } from "@/lib/dashboard/model";
import { REGIONS } from "@/supabase/functions/_shared/catalog.ts";

import { ChinaTable } from "./china-table";

function view() {
  const input: DashboardInput = {
    today: "2026-12-18",
    date: "2026-12-17",
    latest: "2026-12-17",
    cmp: "d1",
    fx: [{ rate_date: "2026-12-17", currency: "CNY", krw: 200 }],
    fxMonthly: [],
    china: [
      { price_date: "2026-12-17", region: "jinxiang", grade: "ybhj", low: 1.57, high: 1.67 },
      { price_date: "2026-12-17", region: "jinxiang", grade: "mill", low: 1.2, high: 1.3 },
    ],
    chinaArticles: REGIONS.map((r) => ({ region: r.key, price_date: "2026-12-17" })),
    jinxiangHistory: [],
    atDaily: [],
    atDays: [],
    kamis: [],
    customsMonths: [],
    imports: [],
    totals: [],
    chartImports: [],
    frozenTrades: [],
    supply: [],
    supplyNotices: [],
    insight: null,
    ym: null,
    country: null,
  };
  return buildDashboard(input);
}

describe("China origin table", () => {
  it("lists the regions that quote the grade and names the others in one sentence", () => {
    render(<ChinaTable regions={view().china} why={view().chinaWhy} than="하루 전보다" explanation={[]} />);
    expect(screen.getAllByRole("button", { expanded: false, name: /진샹/ })).toHaveLength(1);
    expect(screen.getByText(/펑현은 일반 혼급 시세를 올리지 않습니다/)).toHaveTextContent("창산, 라이우");
    // (1.57 + 1.67) / 2 × 2 × 200
    expect(screen.getAllByText("648")[0]).toBeVisible();
  });

  it("opens a region's grades on click and closes them on a second click", async () => {
    const user = userEvent.setup();
    render(<ChinaTable regions={view().china} why={view().chinaWhy} than="하루 전보다" explanation={[]} />);
    const toggle = screen.getByRole("button", { name: /진샹 종합/ });
    const detail = document.getElementById(toggle.getAttribute("aria-controls")!)!;
    expect(detail).not.toBeVisible();

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "true");
    expect(detail).toBeVisible();
    expect(within(detail).getByText("1.20–1.30위안/근")).toBeInTheDocument();
    expect(within(detail).getAllByText("시세 없음")).toHaveLength(3);

    await user.click(toggle);
    expect(toggle).toHaveAttribute("aria-expanded", "false");
    expect(detail).not.toBeVisible();
  });
});
