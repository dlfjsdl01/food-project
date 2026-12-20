"use client";

import Link from "next/link";
import { useActionState, useEffect, useState } from "react";
import { toast } from "sonner";

import { type SaveSupplyState, saveSupply } from "@/app/supply/actions";
import { OptionSelect } from "@/components/dashboard/option-select";
import { Button, buttonVariants } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ymLabel } from "@/lib/dashboard/format";
import type { SupplyReport } from "@/lib/dashboard/model";
import { SUPPLY_NUMBERS, type SupplyValues } from "@/lib/supply/parse";
import { cn } from "@/lib/utils";
import { addMonths } from "@/supabase/functions/_shared/kst.ts";

export type SupplyEntry = SupplyReport;

const initial: SaveSupplyState = { version: 0, values: null, errors: {}, error: null, saved: null };

function valuesOf(r: SupplyEntry | undefined, meeting: string): SupplyValues {
  // Do not round values that were stored with more precision than the display formatter.
  const n = (v: number | null | undefined) => (v == null ? "" : String(v));
  return {
    meeting,
    published_on: r?.published_on ?? "",
    source_url: r?.source_url ?? "",
    planted_area: n(r?.planted_area),
    yield_per_mu: n(r?.yield_per_mu),
    production: n(r?.production),
    exports: n(r?.exports),
    opening_stock: n(r?.opening_stock),
    closing_stock: n(r?.closing_stock),
    processing: n(r?.processing),
    wholesale_price: r?.wholesale_price_high == null ? n(r?.wholesale_price) : `${n(r.wholesale_price)}-${n(r.wholesale_price_high)}`,
  };
}

export function SupplyForm({ reports, thisMonth }: { reports: SupplyEntry[]; thisMonth: string }) {
  const [state, action, pending] = useActionState(saveSupply, initial);
  const [meeting, setMeeting] = useState(thisMonth);
  const existing = reports.find((r) => r.meeting === meeting);

  useEffect(() => {
    if (state.saved) toast.success(state.saved);
  }, [state.saved, state.version]);

  const months = new Set<string>(reports.map((r) => r.meeting));
  for (let i = 0; i < 24; i++) months.add(addMonths(thisMonth, -i));
  const options = [...months].sort().reverse().map((m) => ({ value: m, label: `${ymLabel(m)} 회의` }));

  // after a failed save keep what was typed; otherwise start from the chosen meeting's saved values
  const values = state.values && state.values.meeting === meeting ? state.values : valuesOf(existing, meeting);
  const err = state.values && state.values.meeting === meeting ? state.errors : {};

  return (
    <Card className="min-w-0 gap-0 py-0">
      <form action={action} key={`${meeting}:${state.version}`} noValidate>
        <div className="border-b px-4 py-3">
          <h3 className="text-base font-semibold">직접 입력하거나 고치기</h3>
        </div>
        <div className="grid grid-cols-1 gap-x-4 gap-y-3.5 p-4 min-[34rem]:grid-cols-2">
          <Field>
            <FieldLabel htmlFor="s-meeting">발표 회의</FieldLabel>
            <OptionSelect id="s-meeting" name="meeting" options={options} value={meeting} onChange={setMeeting} className="min-w-0 w-full max-w-full" />
            {existing ? <FieldDescription>이미 있는 발표입니다. 저장하면 이 발표의 값을 고치고, 자동 읽기가 다시 바꾸지 않습니다.</FieldDescription> : null}
          </Field>
          <Field data-invalid={err.published_on ? true : undefined}>
            <FieldLabel htmlFor="s-published">발표일</FieldLabel>
            <span className="block h-11 w-full max-w-full min-w-0 box-border rounded-md bg-card px-3 inset-ring inset-ring-input focus-within:inset-ring-ring focus-within:ring-[3px] focus-within:ring-ring/50">
              <Input id="s-published" name="published_on" type="date" defaultValue={values.published_on} aria-invalid={err.published_on ? true : undefined} className="block h-full w-full min-w-0 max-w-full appearance-none border-0 bg-transparent p-0 text-[17px] outline-none dark:scheme-dark" />
            </span>
            {err.published_on ? <FieldError>{err.published_on}</FieldError> : null}
          </Field>
          <Field className="min-[34rem]:col-span-2" data-invalid={err.source_url ? true : undefined}>
            <FieldLabel htmlFor="s-url">원문 주소</FieldLabel>
            <Input id="s-url" name="source_url" type="url" inputMode="url" defaultValue={values.source_url} placeholder="https://" aria-invalid={err.source_url ? true : undefined} />
            {err.source_url ? <FieldError>{err.source_url}</FieldError> : null}
          </Field>
          {SUPPLY_NUMBERS.map((f) => (
            <Field key={f.name} data-invalid={err[f.name] ? true : undefined}>
              <FieldLabel htmlFor={`s-${f.name}`}>{f.label}</FieldLabel>
              <div className="flex items-center gap-1.5">
                <Input id={`s-${f.name}`} name={f.name} inputMode={f.name === "wholesale_price" ? "text" : "decimal"} defaultValue={values[f.name]} className="min-w-0 flex-1" aria-invalid={err[f.name] ? true : undefined} />
                <span className="text-sm text-muted-foreground">
                  {f.unit}
                </span>
              </div>
              {f.name === "wholesale_price" ? <FieldDescription>표에 범위로 나오면 9-10처럼 적습니다. 숫자 하나면 최근 달의 값으로 봅니다.</FieldDescription> : null}
              {err[f.name] ? <FieldError>{err[f.name]}</FieldError> : null}
            </Field>
          ))}
        </div>
        <div className={cn("flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3", state.error && "justify-between")}>
          {state.error ? (
            <p role="alert" className="text-sm text-destructive">
              {state.error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Link href="/" className={buttonVariants({ variant: "outline" })}>
              취소
            </Link>
            <Button type="submit" disabled={pending}>
              {pending ? "저장 중…" : "저장"}
            </Button>
          </div>
        </div>
      </form>
    </Card>
  );
}
