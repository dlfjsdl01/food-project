import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";

import { DateField, Editor } from "./news-list";

vi.mock("@/app/news/actions", () => ({ reviewNews: vi.fn(), toggleNewsFavorite: vi.fn() }));

it("날짜는 높이 44px의 바깥 칸에 맞고 입력 자체에는 여백이나 테두리를 더하지 않는다", () => {
  render(<DateField label="시작일" name="from" value="2026-12-18" max="2026-12-20" />);

  const input = screen.getByLabelText("시작일");
  const shell = input.parentElement!;
  expect(input).toHaveAttribute("type", "date");
  expect(input).toHaveAttribute("name", "from");
  expect(input).toHaveAttribute("max", "2026-12-20");
  expect(input).toHaveValue("2026-12-18");
  expect(input).toHaveClass("h-full", "w-full", "min-w-0", "max-w-full", "block", "appearance-none", "p-0", "border-0", "bg-transparent", "text-[17px]");
  expect(shell).toHaveClass("h-11", "w-full", "min-w-0", "max-w-full", "px-3", "inset-ring", "focus-within:ring-[3px]");
  expect(shell).not.toHaveClass("overflow-hidden");
});

it("기간 조회 폼이 두 날짜를 각각 전송하고 종료일을 바꿀 수 있다", () => {
  render(
    <form aria-label="기간 조회">
      <DateField label="시작일" name="from" value="2026-12-17" max="2026-12-20" />
      <DateField label="종료일" name="to" value="2026-12-19" max="2026-12-20" />
    </form>,
  );
  const end = screen.getByLabelText("종료일");
  expect(end.id).not.toBe(screen.getByLabelText("시작일").id);
  fireEvent.change(end, { target: { value: "2026-12-20" } });
  const form = screen.getByRole<HTMLFormElement>("form", { name: "기간 조회" });
  expect(Object.fromEntries(new FormData(form))).toEqual({ from: "2026-12-17", to: "2026-12-20" });
});

it("직접 등록 원문 발표일도 같은 날짜 컨트롤을 사용한다", () => {
  render(<Editor />);

  const input = screen.getByLabelText("원문 발표일");
  expect(input).toHaveAttribute("name", "published_at");
  expect(input).toBeRequired();
  expect(input).toHaveAttribute("max");
  expect(input.parentElement).toHaveClass("h-11", "inset-ring");
});
