"use client";

import { useEffect, useState } from "react";

import type { SectionId } from "@/lib/dashboard/model";
import { cn } from "@/lib/utils";

const SECTIONS: { id: SectionId; short: string; name: string }[] = [
  { id: "top", short: "요약", name: "한눈에 보기" },
  { id: "china", short: "중국", name: "중국 산지 시세" },
  { id: "domestic", short: "국내", name: "국내 시세" },
  { id: "trend", short: "추이", name: "가격 추이" },
  { id: "imports", short: "수입", name: "한국 마늘 수입" },
  { id: "supply", short: "수급", name: "중국 마늘 수급" },
];

/** A link to a section of this screen. It scrolls without adding a step to the browser's history, and moves focus along. */
export function JumpLink({ to, onClick, ...props }: { to: SectionId } & Omit<React.ComponentProps<"a">, "href">) {
  return (
    <a
      href={`#${to}`}
      onClick={(e) => {
        onClick?.(e);
        const target = document.getElementById(to);
        if (!target || e.metaKey || e.ctrlKey || e.shiftKey) return;
        e.preventDefault();
        const behavior = matchMedia("(prefers-reduced-motion: reduce)").matches ? "instant" : "smooth";
        if (to === "top") window.scrollTo({ top: 0, behavior });
        else target.scrollIntoView({ behavior, block: "start" });
        target.focus({ preventScroll: true });
      }}
      {...props}
    />
  );
}

/** The section whose top has passed the upper third of the window; at the very bottom, the last one. */
function currentSection(): SectionId {
  const doc = document.documentElement;
  if (window.scrollY > 50 && window.scrollY + window.innerHeight >= doc.scrollHeight - 4) return SECTIONS.at(-1)!.id;
  let on: SectionId = "top";
  for (const { id } of SECTIONS.slice(1)) {
    const el = document.getElementById(id);
    if (el && el.getBoundingClientRect().top < window.innerHeight * 0.35) on = id;
  }
  return on;
}

/** Jumps between sections: fixed to the bottom of a phone, to the top of a PC. Each place holds its own, so reading order matches. */
export function SectionNav({ place }: { place: "top" | "bottom" }) {
  const [current, setCurrent] = useState<SectionId>("top");
  useEffect(() => {
    const mark = () => setCurrent(currentSection());
    mark();
    window.addEventListener("scroll", mark, { passive: true });
    window.addEventListener("resize", mark);
    return () => {
      window.removeEventListener("scroll", mark);
      window.removeEventListener("resize", mark);
    };
  }, []);
  return (
    <nav
      aria-label="화면 안에서 이동"
      className={cn("sticky z-20 bg-card", place === "top" ? "top-0 border-b px-6 py-1 max-pc:hidden" : "bottom-0 border-t px-1.5 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] pc:hidden")}
    >
      <ul className={cn("flex", place === "top" && "mx-auto max-w-[1120px] gap-1")}>
        {SECTIONS.map((s) => (
          <li key={s.id} className={place === "bottom" ? "flex-1" : undefined}>
            <JumpLink
              to={s.id}
              aria-current={current === s.id ? "location" : undefined}
              className={cn(
                "flex items-center justify-center rounded-xl font-medium whitespace-nowrap text-muted-foreground outline-none focus-visible:ring-[3px] focus-visible:ring-ring aria-[current]:bg-line-now/10 aria-[current]:font-bold aria-[current]:text-line-now",
                place === "top" ? "h-11 px-4 hover:text-foreground" : "h-12.5",
              )}
            >
              {place === "top" ? s.name : s.short}
            </JumpLink>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** A section the bars can jump to. Its top padding keeps the title clear of the bar. */
export function Section({ id, className, ...props }: { id: SectionId } & React.ComponentProps<"section">) {
  return <section id={id} tabIndex={-1} className={cn("scroll-mt-1 pt-9 outline-none pc:scroll-mt-5 pc:pt-12", className)} {...props} />;
}
