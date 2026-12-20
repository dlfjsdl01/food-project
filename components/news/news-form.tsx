"use client";

import { useEffect, useRef, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { reviewNews, type NewsResult } from "@/app/news/actions";
import { Button } from "@/components/ui/button";

const messages = {
  invalid: "필수 항목과 원문 주소, 날짜를 확인하세요.",
  failed: "저장하지 못했습니다. 입력 내용을 확인하고 다시 시도하세요.",
  duplicate: "이미 등록된 원문 주소입니다.",
  translation: "한글 제목을 입력하세요. 본문 요약에는 서로 다른 세 줄과 시장 영향이 필요합니다. 기존 요약은 지울 수 없습니다.",
  signedOut: "관리자 로그인을 확인한 뒤 다시 시도하세요.",
  note: "기사는 저장했지만 메모를 저장하지 못했습니다. 메모를 확인한 뒤 다시 저장하세요.",
  saved: "저장했습니다.",
};

type Props = { editing: boolean; children: ReactNode; translation: ReactNode; footer: ReactNode };

export function NewsForm({ editing, children, translation, footer }: Props) {
  const formRef = useRef<HTMLFormElement>(null);
  const [enabled, setEnabled] = useState(false);
  const [dirty, setDirty] = useState(false);
  const [pending, setPending] = useState(false);
  const [result, setResult] = useState<NewsResult["code"] | null>(null);
  const [noteRetry, setNoteRetry] = useState("");

  // Keep private notes in the open form, never in URLs or browser storage.
  useEffect(() => {
    if (!dirty) return;
    function unload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    function navigate(event: MouseEvent) {
      if (document.querySelector("form[data-dirty]") !== formRef.current) return;
      const link = event.target instanceof Element && event.target.closest("a[href]");
      if (!link || link.getAttribute("target") === "_blank" || event.defaultPrevented ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      if (!window.confirm("저장하지 않은 수정 내용이 있습니다. 이 화면을 나갈까요?")) event.preventDefault();
    }
    window.addEventListener("beforeunload", unload);
    document.addEventListener("click", navigate, true);
    return () => {
      window.removeEventListener("beforeunload", unload);
      document.removeEventListener("click", navigate, true);
    };
  }, [dirty]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const form = event.currentTarget;
    const data = new FormData(form);
    if (noteRetry) data.set("retry_note", noteRetry);
    setPending(true);
    setResult(null);
    try {
      const response = await reviewNews(data);
      setResult(response.code);
      if (response.code === "note") setNoteRetry(response.id);
      if (response.code === "saved") {
        setDirty(false);
        setNoteRetry("");
        setEnabled(false);
        if (!editing) form.reset();
        toast.success(messages.saved);
      }
    } catch {
      setResult("failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <form ref={formRef} data-dirty={dirty ? "" : undefined} method="post" onSubmit={save} aria-busy={pending} onChange={() => { setDirty(true); setResult(null); }}>
      <fieldset disabled={pending} className="grid min-w-0 grid-cols-1 gap-3 py-3 text-sm sm:grid-cols-2">
        {noteRetry ? <p className="col-span-full">저장한 기사에 메모만 다시 저장합니다.</p> : null}
        {!noteRetry && children}
        {!noteRetry && translation && (
          <>
            <label className="inline-flex min-h-11 items-center gap-2 sm:col-span-2">
              <input type="checkbox" name="edit_translation" value="1" checked={enabled}
                onChange={event => setEnabled(event.currentTarget.checked)} />
              번역·요약 수정 내용도 저장
            </label>
            <fieldset disabled={!enabled} className="col-span-full grid min-w-0 grid-cols-1 gap-3 disabled:opacity-60 sm:grid-cols-2">
              {translation}
            </fieldset>
          </>
        )}
        {footer}
        <Button className="h-auto min-h-11 self-end whitespace-normal" disabled={pending} type="submit">
          {pending ? "저장 중…" : "저장"}
        </Button>
        {result && <p className="col-span-full font-semibold" role={result === "saved" ? "status" : "alert"}>{messages[result]}</p>}
      </fieldset>
    </form>
  );
}
