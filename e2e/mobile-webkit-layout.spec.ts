import { test, expect } from "@playwright/test";
import { openFixture } from "./open-fixture";

for (const [width, height] of [[320,568],[375,667],[390,844],[402,874],[430,932],[844,390]]) {
  test(`편집 화면 ${width} × ${height}`, async ({ page }) => {
    await page.setViewportSize({width, height});
    await openFixture(page);
    await page.getByText("＋ 원문 링크 직접 등록").click();
    await expect(page.locator("li").filter({ hasText: "2026년 예상 생산량 1,645만 톤" })).toBeVisible();
    await expect(page.locator("li").filter({ hasText: "예상 수출량 338만 톤" })).toBeVisible();
    await expect(page.locator("li").filter({ hasText: /연말 예상 재고 337만 톤/ })).toBeVisible();
    const source = page.getByRole("link", { name: /중국 농업농촌부 원문/ });
    await expect(source).toHaveAttribute("href","https://scs.moa.gov.cn/jcyj/202610/t20261009_6488437.htm");
    await expect(source).toHaveAttribute("target","_blank");
    await page.getByText("국내 시장 영향 보기",{exact:true}).click();
    await expect(page.locator("p").filter({ hasText: /중국의 재고가 늘고/ })).toBeVisible();
    await page.getByText("상세 요약 보기",{exact:true}).click();
    const editors = page.getByText("상태·분류·비공개 메모 수정");
    await editors.first().click();
    const title = page.locator('input[name=translated_title]').first();
    await expect(title).toBeDisabled();
    const enable = page.locator('[name=edit_translation]');
    await enable.first().check();
    await expect(title).toBeEnabled();
    await editors.last().click();
    const reportTitle = page.locator('input[name=translated_title]').last();
    const reportLines = page.locator('textarea[name=summary_lines]').last();
    await expect(reportTitle).toHaveValue("중국 마늘 생산·수출·재고 전망과 주요 산지 현황");
    await expect(reportLines).toBeDisabled();
    await expect(reportLines).toHaveValue(/1,645만 톤\n예상 수출량 338만 톤\n연말 예상 재고 337만 톤/);
    await enable.last().check();
    await expect(reportLines).toBeEnabled();
    await reportLines.fill("관리자 작성 내용");
    await enable.last().uncheck();
    await expect(reportLines).toBeDisabled();
    await enable.last().check();
    await expect(reportLines).toHaveValue("관리자 작성 내용");
    await expect(page.locator('[name=production]')).toHaveValue("17.34567");
    for (const zoom of [100, 150, 200]) {
      await page.evaluate(z => { document.documentElement.style.fontSize = z + "%"; }, zoom);
      const layout = await page.evaluate(() => {
        const root = document.documentElement;
        const active = Array.from(document.querySelectorAll("main *")).filter(el => {
          const rect = el.getBoundingClientRect();
          return rect.width > 0 && rect.height > 0;
        });
        const escaped = active.filter(el => {
          const rect = el.getBoundingClientRect();
          return rect.left < -0.5 || rect.right > root.clientWidth + 0.5 ||
            (!el.matches("input,textarea,select,option,svg,span") && el.clientWidth > 0 && el.scrollWidth > el.clientWidth + 2);
        });
        const fields = active.filter(n => n.matches("[type=date]")).map(n => {
          if (!n.parentElement) return -1;
          const r = n.getBoundingClientRect();
          const b = n.parentElement.getBoundingClientRect();
          return Math.ceil(Math.max(0, r.right - b.right, b.left - r.left, 44 - r.height));
        });
        return {
          scroll: root.scrollWidth - root.clientWidth, fields,
          escaped: escaped.slice(0, 8).map(n => [n.tagName, String(n.className).substring(0, 46), n.scrollWidth - n.clientWidth]),
        };
      });
      expect.soft(layout, String(zoom)).toEqual({ scroll: 0, fields: [0, 0, 0, 0], escaped: [] });
    }
    // Simulate reduced usable height and focus. Native keyboards require a real phone.
    await page.setViewportSize({width, height:300});
    const draft = page.locator("input[name=title]");
    await draft.fill("등록 중인 다른 기사");
    await title.fill('마늘 저장 가격');
    await title.scrollIntoViewIfNeeded();
    await expect(title).toBeFocused();
    await expect(title).toBeInViewport();
    await page.getByRole("button",{name:"저장",exact:true}).last().click();
    await expect(page.getByRole("alert")).toContainText("저장하지 못했습니다");
    await expect(title).toHaveValue("마늘 저장 가격");
    await expect(draft).toHaveValue("등록 중인 다른 기사");
    await page.locator("textarea[name=note]").last().fill("재검토");
    await page.getByRole("button", { name: "저장", exact: true }).last().click();
    await expect(page.getByRole("status").filter({ hasText: "저장했습니다" })).toBeVisible();
    await expect(draft).toHaveValue("등록 중인 다른 기사");
  });
}
