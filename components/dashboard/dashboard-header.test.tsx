import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { DashboardHeader } from "./dashboard-header";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));
vi.mock("@/app/login/actions", () => ({ signOut: vi.fn() }));

it.each([true, false])("모바일 메뉴를 두 열로 열고 닫는다 (관리자 %s)", (isAdmin) => {
  render(<DashboardHeader title="아침 화면" subtitle="기준일" date="2026-12-19" latest="2026-12-19" query={{}} isAdmin={isAdmin} />);
  const toggle = screen.getByRole("button", { name: /메뉴/ });
  const menu = document.getElementById(toggle.getAttribute("aria-controls")!)!;
  expect(menu).not.toBeVisible();
  fireEvent.click(toggle);
  expect(toggle).toHaveAttribute("aria-expanded", "true");
  expect(menu).toBeVisible();
  expect(menu.firstElementChild).toHaveClass("grid-cols-2", "min-w-0");
  const panel = within(menu);
  const date = panel.getByLabelText("다른 날짜 보기");
  expect(date).toHaveClass("w-full", "min-w-0", "h-11");
  expect(date.parentElement).toHaveClass("col-span-2");
  const controls = [...panel.getAllByRole("link"), panel.getByRole("button", { name: "로그아웃" })];
  expect(controls).toHaveLength(isAdmin ? 5 : 4);
  for (const control of controls) expect(control).toHaveClass("w-full", "h-11", "min-w-0");
  expect(panel.getByRole("link", { name: "마늘 뉴스" })).toHaveAttribute("href", "/news");
  expect(panel.getByRole("link", { name: "질문하기" }).classList.contains("col-span-2")).toBe(isAdmin);
  expect(!!panel.queryByRole("link", { name: "수집 관리자" })).toBe(isAdmin);
  fireEvent.click(toggle);
  expect(menu).not.toBeVisible();
});
