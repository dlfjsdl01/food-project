import { expect, test } from "@playwright/test";
import { openFixture } from "./open-fixture";

test("로그인 입력과 제출 버튼을 작은 화면에서도 사용할 수 있다", async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await openFixture(page);
  const form = page.getByRole("region", { name: "로그인" });
  await expect(form.getByLabel("이메일")).toBeVisible();
  await expect(form.getByLabel("비밀번호")).toHaveAttribute("type", "password");
  await expect(form.getByRole("button", { name: "로그인" })).toBeEnabled();
});
