"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

export type DashboardQuery = { date?: string; cmp?: string; ym?: string; country?: string };

/** Moves the morning screen to other choices, keeping the rest of the address. */
export function useDashboardUrl(current: DashboardQuery) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  /** `optimistic` runs inside the transition, so the control can show the choice before the numbers arrive. */
  function go(patch: DashboardQuery, optimistic?: () => void) {
    const next = { ...current, ...patch };
    const qs = new URLSearchParams();
    for (const [k, v] of Object.entries(next)) if (v) qs.set(k, v);
    const s = qs.toString();
    startTransition(() => {
      optimistic?.();
      router.push(s ? `/?${s}` : "/", { scroll: false });
    });
  }
  return { go, pending };
}
