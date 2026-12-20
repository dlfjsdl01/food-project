"use client";

import Link from "next/link";
import { useId, useState } from "react";

import { signOut } from "@/app/login/actions";
import { AskLink } from "@/components/ask/ask-link";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

import { Chevron } from "./marks";
import { type DashboardQuery, useDashboardUrl } from "./use-dashboard-url";

/** Earliest day the date box offers; days before the record start show the empty state. */
const PICKER_MIN = "2020-01-01";

function DateBox({ date, latest, query, label, className, mobile = false }: {
  date: string; latest: string; query: DashboardQuery; label: string; className?: string; mobile?: boolean;
}) {
  const id = useId();
  const { go, pending } = useDashboardUrl(query);
  // what is typed so far, until the screen shows that day
  const [draft, setDraft] = useState({ shown: date, text: date });
  if (draft.shown !== date) setDraft({ shown: date, text: date });
  const field = (
    <Input
      id={id}
      type="date"
      className={mobile
        ? "block h-full w-full max-w-full min-w-0 appearance-none rounded-none border-0 bg-transparent p-0 focus-visible:ring-0 dark:scheme-dark"
        : "w-full min-w-0 dark:scheme-dark pc:w-auto"}
      aria-busy={pending}
      min={PICKER_MIN}
      max={latest}
      value={draft.text}
      onChange={(e) => {
        const v = e.target.value;
        setDraft({ shown: date, text: v });
        // a year typed digit by digit passes through days like 0202-12-17
        if (v < PICKER_MIN) return;
        go({ date: v >= latest ? undefined : v });
      }}
    />
  );
  return (
    <label htmlFor={id} className={className}>
      <span className="min-w-0 shrink-0 font-semibold pc:text-sm pc:font-normal pc:text-muted-foreground">
        {label}
      </span>
      {/* iOS WebKit can add padding and borders to the native date field's 100% width (bug 301648). */}
      {mobile ? (
        <span className="block h-11 w-full max-w-full min-w-0 box-border rounded-4xl bg-input/30 px-4 inset-ring inset-ring-input focus-within:inset-ring-ring focus-within:ring-[3px] focus-within:ring-ring/50">
          {field}
        </span>
      ) : field}
    </label>
  );
}

export function DashboardHeader({ title, subtitle, date, latest, query, isAdmin = false }: { title: string; subtitle: string; date: string; latest: string; query: DashboardQuery; isAdmin?: boolean }) {
  const [open, setOpen] = useState(false);
  const menu = useId();
  const box = { date, latest, query };
  const links = (button: { variant: "ghost" | "outline"; className?: string }) => (
    <>
      <Link href="/supply" className={cn(buttonVariants({ variant: button.variant }), "font-semibold", button.className)}>
        중국 수급표
      </Link>
      <Link href="/news" className={cn(buttonVariants({ variant: button.variant }), "font-semibold", button.className)}>
        마늘 뉴스
      </Link>
      {isAdmin ? <Link href="/admin" className={cn(buttonVariants({ variant: button.variant }), "font-semibold", button.className)}>수집 관리자</Link> : null}
      <form action={signOut} className="contents">
        <Button type="submit" variant={button.variant} className={cn("font-semibold", button.className)}>
          로그아웃
        </Button>
      </form>
    </>
  );
  return (
    <header>
      <div className="flex items-center justify-between gap-3 pt-3.5 pb-3 pc:pt-4.5">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-muted-foreground max-pc:hidden">마늘 모니터링 시스템</p>
          <h1 className="text-xl font-bold tracking-tight">{title}</h1>
          <p className="text-sm text-muted-foreground">{subtitle}</p>
        </div>
        <Button variant="outline" aria-expanded={open} aria-controls={menu} onClick={() => setOpen(!open)} className="font-semibold pc:hidden">
          메뉴
          <Chevron />
        </Button>
        <div className="flex items-center gap-2 max-pc:hidden">
          <DateBox {...box} label="기준일" className="flex items-center gap-2" />
          <AskLink className={cn(buttonVariants({ variant: "ghost" }), "font-semibold")}>질문하기</AskLink>
          {links({ variant: "ghost" })}
        </div>
      </div>
      <div id={menu} hidden={!open} className="pc:hidden">
        <div className="mb-3.5 grid min-w-0 grid-cols-2 gap-2.5 rounded-2xl bg-muted px-4 py-3.5">
          <DateBox {...box} mobile label="다른 날짜 보기" className="col-span-2 grid min-w-0 grid-cols-1 gap-1.5" />
          <AskLink className={cn(buttonVariants({ variant: "outline" }), "w-full min-w-0 bg-card px-2 font-semibold", isAdmin && "col-span-2")}>질문하기</AskLink>
          {links({ variant: "outline", className: "w-full min-w-0 bg-card px-2" })}
        </div>
      </div>
    </header>
  );
}
