import { expect, test, type Locator, type Page } from "@playwright/test";
import { E2E_ADMIN } from "../seed-data.js";
import { focusChat, prepareChatLogin } from "../helpers/chat.js";
import { CONTENT_SECURITY_POLICY } from "../../src/server/securityHeaders.js";

test.use({ hasTouch: true, serviceWorkers: "block" });

// Match both the development module and its production chunk.
const coreModule = /\/(?:src\/client\/App\.vue(?:\?|$)|assets\/app-features-[^/]+\.js(?:\?|$))/;
const settingsModule = /\/(?:src\/client\/features\/settings\/SettingsPanel\.vue(?:\?|$)|assets\/SettingsPanel-[^/]+\.js(?:\?|$))/;
const pageErrors = new WeakMap<Page, string[]>();

test.beforeEach(async ({ page }) => {
  const errors: string[] = [];
  pageErrors.set(page, errors);
  page.on("pageerror", error => {
    // These tests deliberately abort module requests; keep all other runtime
    // failures visible, including async workspace refs during startup.
    if (!/fetch dynamically imported|Importing a module script failed/i.test(error.message)) errors.push(error.message);
  });
  await page.route("**/*", route => ["127.0.0.1", "localhost"].includes(new URL(route.request().url()).hostname) ? route.continue() : route.abort());
});

test.afterEach(async ({ page }) => { expect(pageErrors.get(page)).toEqual([]); });

test("资源错误提示脚本不可用时仍能操作已启动的聊天室", async ({ page }) => {
  await page.route(/\/chat-startup\.js(?:\?|$)/, route => route.abort("failed"));
  await page.goto("/");
  await expect(page.locator("#app-resource-status")).toBeHidden();
  await page.getByPlaceholder("用户名").click();
  await expect(page.getByPlaceholder("用户名")).toBeFocused();
});

test("首屏代码请求中断时保留独立错误提示，恢复网络后可重新加载", async ({ page }) => {
  await page.route(coreModule, route => route.abort("failed"));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const status = page.locator("#app-resource-status");
  await expect(status).toBeVisible();
  await expect(status).toHaveRole("alert");
  await expect(status).toContainText("聊天室资源没有加载完成");
  expect((await status.boundingBox())!.height).toBeLessThan(page.viewportSize()!.height / 2);
  await page.unroute(coreModule);
  await status.getByRole("button", { name: "重新加载", exact: true }).click();
  await expect(page.getByPlaceholder("用户名")).toBeVisible();
  await expect(status).toBeHidden();
});

test("生产安全策略下慢速冷启动不显示下载遮罩，加载完成后可操作登录", async ({ page }) => {
  await page.route("/", async route => {
    const response = await route.fetch();
    await route.fulfill({
      response,
      headers: { ...response.headers(), "content-security-policy": CONTENT_SECURITY_POLICY }
    });
  });
  let release!: () => void;
  const gate = new Promise<void>(resolve => { release = resolve; });
  await page.route(coreModule, async route => { await gate; await route.continue(); });
  await page.clock.install();
  const status = page.locator("#app-resource-status");
  try {
    await page.goto("/", { waitUntil: "commit" });
    await expect(status).toHaveCount(1);
    await expect(status).toBeHidden();
    await page.clock.fastForward(16_000);
    await expect(status).toBeHidden();
    await expect(page.getByPlaceholder("用户名")).toHaveCount(0);
  } finally { release(); }
  await expect(page.getByPlaceholder("用户名")).toBeVisible();
  await expect(status).toBeHidden();
  await page.getByPlaceholder("用户名").click();
  await expect(page.getByPlaceholder("用户名")).toBeFocused();
});

test("首屏样式失败也必须保留恢复提示", async ({ page }) => {
  const stylesheet = /\/(?:src\/client\/styles\.css(?:\?|$)|assets\/index-[^/]+\.css(?:\?|$))/;
  await page.route(stylesheet, route => route.abort("failed"));
  await page.goto("/", { waitUntil: "domcontentloaded" });
  const status = page.locator("#app-resource-status");
  await expect(status).toBeVisible();
  await expect(status).toHaveAttribute("role", "alert");
  await page.unroute(stylesheet);
  await status.getByRole("button", { name: "重新加载", exact: true }).click();
  await expect(page.getByPlaceholder("用户名")).toBeVisible();
  await expect(status).toBeHidden();
});

test("按需面板加载失败时给出恢复入口，不影响已经打开的聊天", async ({ page }) => {
  await prepareChatLogin(page, E2E_ADMIN);
  await page.route(settingsModule, route => route.abort("failed"));
  await page.goto("/");
  await expect(page.getByTestId("active-channel-name")).toBeVisible();
  await focusChat(page);
  await page.getByRole("button", { name: "设置", exact: true }).click();
  const status = page.locator(".async-feature-status");
  await expect(status).toContainText("这项功能没有加载完成");
  await expect(page.locator(".composer textarea")).toBeVisible();
  await page.unroute(settingsModule);
  await status.getByRole("button", { name: "重新加载", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toBeVisible();
  await focusChat(page);
  await page.getByRole("button", { name: "设置", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "个人设置" })).toBeVisible();
});

async function tap(page: Page, locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error("Touch target is not visible");
  await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
}

for (const width of [360, 390, 1280]) {
  test(`成员名单在慢请求、连续点按和长按下都能显示私聊（${width}px）`, async ({ page, browserName }) => {
    await page.setViewportSize({ width, height: 844 });
    const token = await prepareChatLogin(page, E2E_ADMIN);
    const displayName = `弱网成员${width}-${browserName}`;
    const created = await page.request.post("/api/admin/accounts", {
      headers: { Authorization: `Bearer ${token}` },
      data: { username: `loading-${browserName}-${width}-${Date.now()}`, displayName, password: "LoadingCheck123!" }
    });
    await expect(created).toBeOK();
    // Story data and avatars are optional: neither may gate the local menu.
    await page.route("**/api/stories/authors/*", route => route.abort("failed"));
    await page.route("**/api/channels/*/members", async route => {
      await new Promise(resolve => setTimeout(resolve, 400));
      await route.continue();
    });
    await page.goto("/");
    await expect(page.getByTestId("active-channel-name")).toBeVisible();
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "成员列表", exact: true }).click();
    const member = page.locator(".member-row").filter({ hasText: displayName });
    await expect(member).toBeVisible();
    await member.scrollIntoViewIfNeeded();

    const touchEnds: boolean[] = [];
    await page.exposeFunction("recordLoadingTouch", (cancelled: boolean) => touchEnds.push(cancelled));
    await page.evaluate(() => {
      window.addEventListener("touchend", event => {
        const record = (window as Window & { recordLoadingTouch?: (cancelled: boolean) => void }).recordLoadingTouch;
        record?.(event.defaultPrevented);
      });
    });
    await tap(page, member);
    const menu = page.locator("[data-member-popover]");
    await expect(menu.getByRole("button", { name: "私聊", exact: true })).toBeEnabled();
    await tap(page, member);
    await expect(menu).toBeVisible();
    expect(touchEnds).toEqual([false, false]);
    const menuBox = await menu.boundingBox();
    expect(menuBox!.x).toBeGreaterThanOrEqual(0);
    expect(menuBox!.x + menuBox!.width).toBeLessThanOrEqual(width);

    // Dismiss first, then hold without releasing the pointer. A later click
    // cannot account for this assertion, and no network response is required.
    await page.keyboard.press("Escape");
    await expect(menu).toHaveCount(0);
    await member.hover();
    await page.mouse.down();
    try {
      await expect(menu.getByRole("button", { name: "私聊", exact: true })).toBeEnabled();
    } finally { await page.mouse.up(); }
    await expect(menu).toBeVisible();
    await menu.getByRole("button", { name: "私聊", exact: true }).click();
    await expect(page.getByTestId("active-channel-name")).toContainText(displayName);
  });
}
