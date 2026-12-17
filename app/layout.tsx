import type { Metadata } from "next";
import { Geist_Mono, IBM_Plex_Sans, Merriweather } from "next/font/google";

import { Toaster } from "@/components/ui/sonner";
import { cn } from "@/lib/utils";

// Korean text: Pretendard, split by unicode-range so a page downloads only the
// slices of the characters it shows (the whole variable font is 2 MB).
import "pretendard/dist/web/variable/pretendardvariable-dynamic-subset.css";
import "./globals.css";

// Latin letters and digits come from the preset's fonts; Hangul falls through to
// Pretendard (see --font-sans and --font-heading in globals.css).
const ibmPlexSans = IBM_Plex_Sans({ subsets: ["latin"], variable: "--font-sans" });
const merriweatherHeading = Merriweather({ subsets: ["latin"], variable: "--font-heading" });
const geistMono = Geist_Mono({ subsets: ["latin"], variable: "--font-geist-mono" });

export const metadata: Metadata = {
  title: "마늘 모니터링 시스템",
  description: "중국 산지 시세, 국내 도매·소매 가격, 수입 통계와 중국 수급표를 한 화면에서 봅니다.",
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="ko" className={cn("h-full antialiased font-sans", ibmPlexSans.variable, merriweatherHeading.variable, geistMono.variable)}>
      <body className="flex min-h-full flex-col">
        {children}
        <Toaster position="bottom-center" />
      </body>
    </html>
  );
}
