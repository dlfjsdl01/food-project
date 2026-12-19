"use client";

import Link from "next/link";
import { useEffect } from "react";

const KEY = "ask:from";

/** Goes to the question screen and remembers where on the morning screen the reader was. */
export function AskLink({ question, onClick, ...props }: { question?: string } & Omit<React.ComponentProps<typeof Link>, "href">) {
  return (
    <Link
      href={question ? `/ask?q=${encodeURIComponent(question)}` : "/ask"}
      onClick={(e) => {
        onClick?.(e);
        sessionStorage.setItem(KEY, JSON.stringify({ href: location.pathname + location.search, y: window.scrollY }));
      }}
      {...props}
    />
  );
}

type From = { href: string; y: number };

function readFrom(): From | null {
  try {
    const from = JSON.parse(sessionStorage.getItem(KEY) ?? "null") as From | null;
    // only ever our own morning screen
    return from && /^\/(\?|$)/.test(from.href) && Number.isFinite(from.y) ? from : null;
  } catch {
    return null;
  }
}

const BACK = "ask:back";

/** The address to go back to; the morning screen then scrolls to where it was left. */
export function leaveForMorning(): string {
  const from = readFrom();
  if (from) sessionStorage.setItem(BACK, String(from.y));
  return from?.href ?? "/";
}

/** On the morning screen: returns to the place "아침 화면으로" was promised to. */
export function ReturnToPlace() {
  useEffect(() => {
    const y = sessionStorage.getItem(BACK);
    if (y == null) return;
    // after the router's own scroll and the charts' first measure
    const frame = requestAnimationFrame(() =>
      requestAnimationFrame(() => {
        sessionStorage.removeItem(BACK);
        window.scrollTo({ top: Number(y), behavior: "instant" });
      }),
    );
    return () => cancelAnimationFrame(frame);
  }, []);
  return null;
}
