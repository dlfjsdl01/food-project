import { beforeEach, expect, it, vi } from "vitest";
import { reviewNews } from "./actions";

const id = "00000000-0000-4000-8000-00000000000a";
const db = vi.hoisted(() => ({
  getClaims: vi.fn(), update: vi.fn(), is: vi.fn(), maybeSingle: vi.fn(), upsert: vi.fn(),
}));
vi.mock("@/lib/supabase/server", () => ({
  createClient: () => ({
    auth: { getClaims: db.getClaims },
    from: () => ({
      update: (changes: unknown) => {
        db.update(changes);
        const query = {
          is: (field: string, value: null) => { db.is(field, value); return query; },
          select: () => ({ maybeSingle: db.maybeSingle }),
        };
        return { eq: () => query };
      },
      upsert: db.upsert,
    }),
  }),
}));
vi.mock("next/cache", () => ({ revalidatePath: vi.fn() }));

function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [name, value] of Object.entries({ id, status: "published", category: "가격", stage: "보도", ...fields })) data.set(name, value);
  return data;
}

beforeEach(() => {
  vi.clearAllMocks();
  db.getClaims.mockResolvedValue({ data: { claims: { app_metadata: { role: "admin" } } } });
  db.maybeSingle.mockResolvedValue({ data: { id }, error: null });
  db.upsert.mockResolvedValue({ error: null });
});

it("관리자 외에는 저장하지 않는다", async () => {
  db.getClaims.mockResolvedValue({ data: { claims: {} } });
  expect(await reviewNews(form({}))).toEqual({ code: "signedOut" });
  expect(db.update).not.toHaveBeenCalled();
});
it("메모만 바꾸면 번역은 쓰지 않는다", async () => {
  expect(await reviewNews(form({ note: "추가 확인" }))).toEqual({ code: "saved" });
  expect(db.update.mock.calls[0][0]).not.toHaveProperty("translated_title");
});
it("빈 번역과 불완전한 세 줄을 거부한다", async () => {
  for (const title of ["", "가격 정보"]) {
    expect(await reviewNews(form({ edit_translation: "1", translated_title: title, summary_lines: title })))
      .toEqual({ code: "translation" });
  }
  expect(db.update).not.toHaveBeenCalled();
});
it("제목만 저장할 때 기존 요약을 덮어쓰지 않는다", async () => {
  db.maybeSingle.mockResolvedValueOnce({ data: null, error: null });
  const data = form({ edit_translation: "1", translated_title: "한글 제목" });
  expect(await reviewNews(data)).toEqual({ code: "translation" });
  expect(db.is).toHaveBeenCalledWith("summary_lines", null);
  expect(await reviewNews(data)).toEqual({ code: "saved" });
});
it("요약 저장 뒤 메모만 실패하면 메모만 다시 저장한다", async () => {
  db.upsert.mockResolvedValueOnce({ error: {} });
  const data = form({ edit_translation: "1", translated_title: "수급", summary_lines: "가격 변동\n출하량\n수확", market_impact: "공급 증가 가능성" });
  expect(await reviewNews(data)).toEqual({ code: "note", id });
  expect(db.update.mock.calls[0][0]).toMatchObject({ summary_status: "edited", translated_title: "수급" });
  expect(await reviewNews(form({ retry_note: id, note: "다시 확인" }))).toEqual({ code: "saved" });
  expect(db.update).toHaveBeenCalledTimes(1);
  expect(db.upsert).toHaveBeenCalledTimes(2);
});
