import { test, expect } from "@playwright/test";
import { prepareChatLogin } from "../helpers/chat.js";
import { E2E_ADMIN } from "../seed-data.js";

for (const width of [360, 390, 1280]) {
  test("room QR exposes only the current origin and fits at " + width, async ({ page, baseURL }) => {
    await page.setViewportSize({ width, height: 780 });
    await page.goto("/?private=not-for-sharing");
    await page.getByRole("button", { name: "使用安卓客户端连接" }).click();
    const image = page.getByRole("img", { name: "当前聊天室地址二维码" });
    await expect(image).toBeVisible();
    await expect(image).toHaveAttribute("src", /^data:image\/gif;base64,/);
    await expect(page.getByText(new URL(baseURL!).origin, { exact: true })).toBeVisible();
    const box = await image.boundingBox();
    expect(box && box.x >= 0 && box.x + box.width <= width).toBeTruthy();
    await page.keyboard.press("Escape");
    await expect(image).not.toBeVisible();
  });
}

test.describe("Android chat controls", () => {
  test.use({ userAgent: "Mozilla/5.0 (Linux; Android 10; Mobile) ChangLiao/test", hasTouch: true, serviceWorkers: "block" });

  test("landscape login and address settings fit on a short screen", async ({ page }) => {
    await page.setViewportSize({ width: 720, height: 320 });
    await page.goto("/");
    await expect(page.getByPlaceholder("密码")).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "登录", exact: true })).toBeInViewport({ ratio: 1 });
    await expect(page.getByRole("button", { name: "畅聊吧设置与服务器管理" })).toBeInViewport({ ratio: 1 });
  });

  test("a remote version change cannot reload the mounted Android page", async ({ page }) => {
    await prepareChatLogin(page, E2E_ADMIN);
    await page.route("**/api/version*", route => route.fulfill({ json: { version: "2.24.4", commit: "a".repeat(40) } }));
    const response = page.waitForResponse(r => new URL(r.url()).pathname === "/api/version");
    await page.goto("/");
    await response;
    const input = page.locator(".composer textarea");
    await expect(input).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.dataset.originalPage = "yes";
      window.dispatchEvent(new CustomEvent("changliao-web-update", { detail: "2.24.4" }));
    });
    // The browser normally reloads after 1200 ms. Native waits for a new WebView.
    await page.waitForTimeout(1800);
    await expect(page.locator("html")).toHaveAttribute("data-original-page", "yes");
    await expect(page.locator(".version-refresh-banner")).toHaveCount(0);
  });

  test("opens native settings and keeps the composer usable across rotation", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 780 });
    await prepareChatLogin(page, E2E_ADMIN);
    await page.addInitScript(() => {
      Object.defineProperty(window, "ChatHost", { value: {
        postMessage(json: string) {
          if (JSON.parse(json).action === "settings") document.documentElement.dataset.openedSettings = "yes";
        }
      } });
    });
    await page.goto("/");
    await page.getByRole("button", { name: "更多管理功能" }).click();
    await page.getByRole("menuitem", { name: "畅聊吧设置" }).click();
    await expect(page.locator("html")).toHaveAttribute("data-opened-settings", "yes");

    const input = page.locator(".composer textarea");
    const height = () => input.evaluate(el => el.getBoundingClientRect().height);
    await expect.poll(height).toBeLessThanOrEqual(40);
    await input.fill("第一行\n第二行\n第三行");
    await expect.poll(height).toBeGreaterThan(60);
    await input.fill("");
    await expect.poll(height).toBeLessThanOrEqual(40);
    await page.getByRole("button", { name: "更多功能", exact: true }).click();
    const drawer = page.locator(".more-drawer");
    for (const landscape of [false, true]) {
      if (landscape) await page.setViewportSize({ width: 800, height: 360 });
      await expect(drawer).toBeVisible();
      await expect.poll(() => drawer.locator(".tool-tile > span").evaluateAll(tiles =>
        tiles.length >= 8 && tiles.every(tile => {
          const box = tile.getBoundingClientRect();
          return box.height === box.width && box.width >= 42;
        })
      )).toBe(true);
      const photo = await drawer.locator(".photo-tool-wrap .tool-tile small").boundingBox();
      const original = await drawer.locator(".original-image-corner").boundingBox();
      expect(photo && original && photo.x + photo.width <= original.x).toBeTruthy();
      if (landscape) {
        expect(await drawer.evaluate(el => el.scrollHeight - el.clientHeight)).toBeLessThanOrEqual(1);
        expect(await page.locator(".chat-pane > .chat-head").evaluate(el => el.clientHeight)).toBeLessThanOrEqual(44);
      }
    }
  });
});
