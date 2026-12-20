import { execFileSync } from "node:child_process";
import type { Page } from "@playwright/test";

let html: string;
export async function openFixture(page: Page) {
  html ??= execFileSync("bun", ["e2e/device.prepare.mjs"], { encoding: "utf8", maxBuffer: 8 * 1024 * 1024 });
  await page.route("**/*", route => route.abort());
  await page.setContent(html);
}
