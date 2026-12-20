import { defineConfig } from "@playwright/test";

// No application server, credentials, live actions or storage state.
export default defineConfig({
  testDir: ".",
  testMatch: /(?:smoke|mobile-webkit-layout)\.spec\.ts$/,
  workers: 2,
  use: { hasTouch: true, isMobile: true, locale: "ko-KR" },
  projects: [
    { name: "webkit", use: { browserName: "webkit" } },
    { name: "chromium", use: { browserName: "chromium" } },
  ],
});
