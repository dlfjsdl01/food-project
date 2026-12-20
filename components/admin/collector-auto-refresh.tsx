"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";

export function CollectorAutoRefresh() {
  const router = useRouter();
  const [enabled, setEnabled] = useState(true);
  useEffect(() => {
    if (!enabled) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refresh, 60_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, enabled]);
  return (
    <div className="flex flex-wrap items-center justify-between gap-2">
      <label className="inline-flex min-h-11 items-center gap-2">
        <input type="checkbox" checked={enabled} onChange={event => setEnabled(event.target.checked)} />
        1분마다 자동 새로고침
      </label>
      <Button type="button" variant="outline" className="h-auto min-h-11 max-w-full whitespace-normal" onClick={() => router.refresh()}>
        지금 새로고침
      </Button>
    </div>
  );
}
