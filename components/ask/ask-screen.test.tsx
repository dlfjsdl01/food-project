import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import type { FixedQuestion } from "@/lib/ask/fixed";
import type { Line } from "@/lib/ask/stream";
import type { Answer } from "@/lib/ask/types";

import { AskScreen, type Asked } from "./ask-screen";

const leaveFeedback = vi.hoisted(() => vi.fn(async () => {}));
vi.mock("@/app/ask/actions", () => ({ leaveFeedback }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const evidence = { title: "국산 깐마늘 도매가", sub: null, columns: [{ label: "때" }, { label: "원/kg" }], rows: [{ cells: [{ text: "지금" }, { text: "5,000" }] }], source: "aT" };
const answer = (first: string, by: Answer["by"] = "code"): Answer => ({ first, rest: "", evidence, next: ["비싼 편인가요?"], by });
const fixed: FixedQuestion[] = [
  { key: "dear", group: "지금 값", q: "비싼 편인가요?", answer: answer("중간쯤입니다.") },
  { key: "src", group: "뜻과 계산", q: "자료는 어디서 오나요?", answer: answer("6곳에서 옵니다.") },
];
const saved: Asked = { id: 7, question: "전에 물은 것", asked_at: "2026-12-10T01:00:00Z", answer: answer("그때의 답입니다.", "ai"), feedback: null };

/** A reply whose lines the test sends one at a time. */
function reply() {
  let to!: ReadableStreamDefaultController<Uint8Array>;
  const body = new ReadableStream<Uint8Array>({ start: (c) => void (to = c) });
  const fetcher = vi.fn(async () => ({ ok: true, status: 200, body }) as unknown as Response);
  vi.stubGlobal("fetch", fetcher);
  return { fetcher, send: (line: Line) => act(async () => to.enqueue(new TextEncoder().encode(`${JSON.stringify(line)}\n`))), end: () => act(async () => to.close()) };
}
const open = (props: Partial<React.ComponentProps<typeof AskScreen>> = {}) => render(<AskScreen fixed={fixed} open={null} history={[]} limit={null} free {...props} />);
const type = async (text: string) => {
  const user = userEvent.setup();
  await user.type(screen.getByRole("textbox"), text);
  await user.click(screen.getByRole("button", { name: "물어보기" }));
  return user;
};

beforeEach(() => {
  sessionStorage.clear();
  vi.stubGlobal("scrollTo", vi.fn());
  leaveFeedback.mockClear();
});

describe("asking", () => {
  it("shows the steps, the table before the sentences, and takes no second question meanwhile", async () => {
    const { send, end } = reply();
    open();
    await type("요즘 도매가는요?");
    expect(screen.getByRole("heading", { name: /요즘 도매가는요/ })).toHaveFocus();
    expect(screen.getByText("질문을 읽고 있습니다")).toBeVisible();
    expect(screen.getByRole("button", { name: "물어보기" })).toBeDisabled();
    await send({ type: "id", id: 3 });
    await send({ type: "find" });
    expect(screen.getByText("자료를 찾고 있습니다")).toBeVisible();
    await send({ type: "write", evidence });
    expect(screen.getByText("5,000")).toBeVisible();
    await send({ type: "done", status: "answered", answer: answer("오천 원입니다.", "ai") });
    await end();
    expect(screen.getByText("오천 원입니다.")).toBeVisible();
    expect(screen.getByText("AI가 정리한 답입니다. 표의 값은 저장해 둔 자료 그대로입니다.")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: "답이 이상해요" }));
    expect(leaveFeedback).toHaveBeenCalledWith({ id: 3 }, "bad");
    expect(screen.getByText("알려 주셔서 고맙습니다. 답을 고치는 데 쓰겠습니다.")).toBeVisible();
    expect(screen.getByRole("button", { name: /요즘 도매가는요\?.*물어봄/ })).toBeVisible();
  });

  it("does not hand a question its own earlier answer when it is asked again", async () => {
    const { fetcher } = reply();
    open({ history: [saved] });
    await userEvent.click(screen.getByRole("button", { name: /전에 물은 것/ }));
    await userEvent.click(screen.getByRole("button", { name: "지금 자료로 다시 물어보기" }));
    const [, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ question: "전에 물은 것", turns: [] });
  });

  it("asks nothing for an empty box", async () => {
    const { fetcher } = reply();
    open();
    await userEvent.click(screen.getByRole("button", { name: "물어보기" }));
    expect(screen.getByRole("alert")).toHaveTextContent("궁금한 점을 적어 주세요.");
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("answers a question with the same letters as a fixed one without the AI", async () => {
    const { fetcher } = reply();
    open();
    await type("비싼편인가요?");
    expect(screen.getByText("중간쯤입니다.")).toBeVisible();
    expect(fetcher).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "도움이 됐어요" }));
    expect(leaveFeedback).toHaveBeenCalledWith({ key: "dear" }, "good");
  });

  it("says so when no answer comes, and offers to ask again", async () => {
    const { send, end } = reply();
    open();
    await type("요즘 도매가는요?");
    await send({ type: "stopped", status: "failed" });
    await end();
    expect(await screen.findByText("지금은 답을 찾지 못했습니다.")).toBeVisible();
    expect(screen.getByRole("button", { name: "다시 물어보기" })).toBeEnabled();
  });

  it("keeps the question when the login has run out, across a new login", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => ({ ok: false, status: 401 }) as Response));
    const { unmount } = open();
    await type("요즘 도매가는요?");
    expect(await screen.findByRole("alert")).toHaveTextContent("다시 로그인해 주세요");
    expect(screen.getByRole("textbox")).toHaveValue("요즘 도매가는요?");
    unmount();
    open();
    expect(screen.getByRole("textbox")).toHaveValue("요즘 도매가는요?");
  });

  it("puts a notice in place of the box when the day's questions are used up", async () => {
    const { send, end } = reply();
    open({ history: [saved] });
    await type("요즘 도매가는요?");
    await send({ type: "limit", limit: "person" });
    await end();
    await waitFor(() => expect(screen.queryByRole("textbox")).toBeNull());
    expect(screen.getByText("오늘은 30번을 모두 물어보셨습니다")).toBeVisible();
    await userEvent.click(screen.getByRole("button", { name: /전에 물은 것/ }));
    expect(screen.getByText("12월 10일(목)에 받은 답입니다.")).toBeVisible();
    expect(screen.queryByRole("button", { name: "지금 자료로 다시 물어보기" })).toBeNull();
  });
});

it("opens on the question it was reached by", () => {
  open({ open: "src" });
  expect(screen.getByText("6곳에서 옵니다.")).toBeVisible();
});

it("without the AI shows the fixed questions and no box", () => {
  open({ free: false });
  expect(screen.queryByRole("textbox")).toBeNull();
  expect(screen.queryByText("내가 물어본 것")).toBeNull();
  expect(screen.getByRole("button", { name: "비싼 편인가요?" })).toBeVisible();
});
