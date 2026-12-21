import { render, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";

import { CollectorJobs, type CollectorJob } from "./collector-jobs";

const job: CollectorJob = {
  source: "china-article-with-an-unbreakably-long-source-token",
  status: "failed",
  attempts: 6,
  run_after: "2026-12-20T12:34:56Z",
  updated_at: "2026-12-20T12:00:00Z",
  state: null,
  target: "wholesale-with-a-very-long-target-token",
  reason: "원문 주소를 확인할 수 없는 긴 실패 원인 토큰입니다.",
};

it("좁은 화면 카드에 수집 작업의 여섯 항목을 모두 보여 준다", () => {
  render(<CollectorJobs jobs={[job]} labels={{ [job.source]: "긴 원천" }} formatRunAfter={() => "2026. 12. 20. 오후 9:34"} />);

  const card = screen.getAllByRole("article")[0];
  expect(card).toHaveClass("min-w-0", "[overflow-wrap:anywhere]");
  for (const label of ["원천", "대상", "상태", "원인", "시도", "다음 실행 가능 시각"]) {
    expect(within(card).getByText(label, { selector: "dt", exact: true })).toBeInTheDocument();
  }
  expect(within(card).getByText("재시도 필요")).toBeInTheDocument();
  expect(within(card).getByText("6/6")).toBeInTheDocument();
  expect(within(card).getByText("도매-with-a-very-long-target-token")).toBeInTheDocument();
  expect(within(card).getByText(job.reason!)).toBeInTheDocument();
  const cells = within(screen.getByRole("table")).getAllByRole("cell");
  const values = Array.from(card.querySelectorAll("dd"), (dd) => dd.textContent);
  expect(values).toHaveLength(6);
  expect(cells.map((c) => c.textContent)).toEqual(values);
});

it("실행 중에는 재시도 시각을 생략하고 대기 중인 작업은 다음 시각을 표시한다", () => {
  render(
    <CollectorJobs
      jobs={[{ ...job, status: "running", reason: null }, { ...job, status: "pending", attempts: 2 }]}
      labels={{}} formatRunAfter={() => "예정 시각"}
    />,
  );
  const [running, pending] = screen.getAllByRole("article");
  expect(within(running).getByText("수집 중")).toBeInTheDocument();
  expect(within(running).queryByText("예정 시각")).not.toBeInTheDocument();
  expect(within(pending).getByText("재시도 대기")).toBeInTheDocument();
  expect(within(pending).getByText("예정 시각")).toBeInTheDocument();
  expect(within(pending).getByText("2/6")).toBeInTheDocument();
});

it("작업이 없으면 모바일 카드와 PC 표 모두 빈 상태를 안내한다", () => {
  render(<CollectorJobs jobs={[]} labels={{}} formatRunAfter={() => ""} />);

  expect(screen.getAllByText("대기 중인 작업이 없습니다.")).toHaveLength(2);
});

it("복구 자료는 시도 횟수와 다음 실행 대신 확인한 건수와 시각을 표시한다", () => {
  render(<CollectorJobs jobs={[{ ...job, source: "kamis", status: "recovered", state: "복구 확인",
    reason: "KAMIS 공식 웹", attempts: 0, confirmed_rows: 62 }]} labels={{}} formatRunAfter={() => "확인된 시간"} />);
  for (const label of ["복구 확인", "복구 경로", "KAMIS 공식 웹", "확인 시각", "62건"]) {
    expect(screen.getAllByText(label)).toHaveLength(2);
  }
  expect(screen.queryByText("62/6")).not.toBeInTheDocument();
  expect(screen.queryByText("다음 실행 가능 시각")).not.toBeInTheDocument();
});
