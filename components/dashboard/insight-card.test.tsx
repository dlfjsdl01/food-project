import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";

import { InsightCard } from "./insight-card";

const ai = { headline: "원가는 덜 내렸습니다.", points: [{ change: "산지 값이 내렸습니다.", meaning: "원가를 낮춥니다." }, { change: "환율이 올랐습니다.", meaning: "원가를 높입니다." }], byAi: true, asOf: "12월 17일(목)까지의 자료" };

describe("insight card", () => {
  it("separates what changed from what it means and says AI wrote it, with the day of the figures", () => {
    render(<InsightCard insight={ai} />);
    expect(screen.getByText("원가는 덜 내렸습니다.")).toBeInTheDocument();
    expect(screen.getAllByText("무엇이 바뀌었나")).toHaveLength(2);
    expect(screen.getAllByText("무슨 뜻인가")).toHaveLength(2);
    expect(screen.getByText(/AI가 정리한 글입니다/)).toHaveTextContent("12월 17일(목)까지의 자료");
  });

  it("does not call the default sentence AI's, and shows nothing without a text", () => {
    const { container, rerender } = render(<InsightCard insight={{ ...ai, byAi: false, points: [{ change: "환율은 1위안에 200.82원입니다.", meaning: "" }] }} />);
    expect(screen.queryByText(/AI가 정리한/)).not.toBeInTheDocument();
    expect(screen.queryByText("무슨 뜻인가")).not.toBeInTheDocument();
    rerender(<InsightCard insight={null} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("opens the rest on a phone with 자세히 읽기", async () => {
    render(<InsightCard insight={ai} />);
    const more = screen.getByRole("button", { name: "자세히 읽기" });
    expect(more).toHaveAttribute("aria-expanded", "false");
    await userEvent.click(more);
    expect(screen.getByRole("button", { name: "접기" })).toHaveAttribute("aria-expanded", "true");
  });
});
