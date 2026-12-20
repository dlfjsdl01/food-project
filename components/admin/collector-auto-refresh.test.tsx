import { fireEvent, render, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { CollectorAutoRefresh } from "./collector-auto-refresh";

const refresh = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));

it("자동 갱신은 1분 간격이며 숨긴 탭이나 끈 상태에서는 멈춘다", () => {
  vi.useFakeTimers();
  const state = vi.spyOn(document, "visibilityState", "get").mockReturnValue("visible");
  const { unmount } = render(<CollectorAutoRefresh />);
  try {
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    state.mockReturnValue("hidden");
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    state.mockReturnValue("visible");
    fireEvent.click(screen.getByRole("checkbox"));
    vi.advanceTimersByTime(60_000);
    expect(refresh).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole("button"));
    expect(refresh).toHaveBeenCalledTimes(2);
  } finally {
    unmount();
    state.mockRestore();
    vi.useRealTimers();
  }
});
