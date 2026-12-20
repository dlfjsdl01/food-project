import { fireEvent, render, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { DashboardHeader } from "./dashboard-header";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ push }) }));
vi.mock("@/app/login/actions", () => ({ signOut: vi.fn() }));

it.each([true, false])("모바일 메뉴를 두 열로 열고 닫는다 (관리자 %s)", (isAdmin) => {
  push.mockClear();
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
  const dateShell = date.parentElement!;
  expect(dateShell).toHaveClass("h-11", "w-full", "min-w-0", "box-border", "px-4", "inset-ring");
  expect(dateShell).not.toHaveClass("overflow-hidden");
  expect(date).toHaveAttribute("type", "date");
  expect(date).toHaveAttribute("min", "2020-01-01");
  expect(date).toHaveAttribute("max", "2026-12-19");
  expect(date).toHaveClass("h-full", "w-full", "min-w-0", "max-w-full", "border-0", "p-0", "appearance-none");
  for (const conflicting of ["border", "px-4", "py-1"]) expect(date).not.toHaveClass(conflicting);
  expect(dateShell.parentElement).toHaveClass("col-span-2");
  fireEvent.change(date, { target: { value: "2026-12-18" } });
  expect(date).toHaveValue("2026-12-18");
  expect(push).toHaveBeenLastCalledWith("/?date=2026-12-18", { scroll: false });
  fireEvent.change(date, { target: { value: "2026-12-19" } });
  expect(push).toHaveBeenLastCalledWith("/", { scroll: false });
  const controls = [...panel.getAllByRole("link"), panel.getByRole("button", { name: "로그아웃" })];
  expect(controls).toHaveLength(isAdmin ? 5 : 4);
  for (const control of controls) expect(control).toHaveClass("w-full", "h-11", "min-w-0");
  expect(panel.getByRole("link", { name: "마늘 뉴스" })).toHaveAttribute("href", "/news");
  expect(panel.getByRole("link", { name: "질문하기" }).classList.contains("col-span-2")).toBe(isAdmin);
  expect(!!panel.queryByRole("link", { name: "수집 관리자" })).toBe(isAdmin);
  fireEvent.click(toggle);
  expect(menu).not.toBeVisible();
});

it("PC 기준일은 공통 Input 스타일과 날짜 필드를 유지한다", () => {
  render(<DashboardHeader title="아침 화면" subtitle="기준일" date="2026-12-19" latest="2026-12-19" query={{}} />);

  const date = screen.getByLabelText("기준일");
  expect(date).toHaveAttribute("type", "date");
  expect(date).toHaveClass("h-11", "w-full", "min-w-0", "border", "px-4", "py-1", "pc:w-auto");
  expect(date).not.toHaveClass("appearance-none");
});
