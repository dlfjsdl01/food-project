"use client";

import Link from "next/link";

import { signOut } from "@/app/login/actions";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { CMP, type CmpKey } from "@/lib/dashboard/model";

import { type DashboardQuery, useDashboardUrl } from "./use-dashboard-url";

/** Earliest day the date box offers; days before the record start show the empty state. */
const PICKER_MIN = "2020-01-01";

export function DashboardHeader({ greeting, date, latest, cmp, query }: { greeting: string; date: string; latest: string; cmp: CmpKey; query: DashboardQuery }) {
  const { go } = useDashboardUrl(query);
  return (
    <header className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-3 border-b pt-2 pb-4">
      <div className="flex flex-col gap-0.5">
        <h1 className="text-lg font-semibold tracking-tight">마늘 모니터링 시스템</h1>
        <p className="text-[13px] text-muted-foreground">{greeting}</p>
      </div>
      <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
        <Input
          type="date"
          aria-label="기준일"
          className="h-8 w-auto flex-1 sm:flex-none"
          min={PICKER_MIN}
          max={latest}
          value={date}
          onChange={(e) => {
            const v = e.target.value;
            if (v) go({ date: v === latest ? undefined : v });
          }}
        />
        <Tabs value={cmp} onValueChange={(v) => go({ cmp: v === "d1" ? undefined : String(v) })} className="w-full sm:w-auto">
          <TabsList aria-label="비교 기준" className="w-full sm:w-auto">
            {(Object.keys(CMP) as CmpKey[]).map((k) => (
              <TabsTrigger key={k} value={k} className="text-xs">
                {CMP[k].toggle}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
        <nav className="flex items-center gap-1">
          <Link href="/supply" className={buttonVariants({ variant: "ghost", size: "sm" })}>
            <span className="max-[480px]:hidden">중국 </span>수급표 입력
          </Link>
          <form action={signOut}>
            <Button type="submit" variant="ghost" size="sm">
              로그아웃
            </Button>
          </form>
        </nav>
      </div>
    </header>
  );
}
