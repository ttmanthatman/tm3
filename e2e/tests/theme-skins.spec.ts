import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_THEME } from "../../src/shared/themes.js";
import { E2E_ADMIN, E2E_MEMBER } from "../seed-data.js";
import { focusChat } from "../helpers/chat.js";

async function login(page: Page, credentials: { username: string; password: string }) {
  const result = await page.request.post("/api/auth/login", { data: credentials });
  expect(result.ok()).toBeTruthy();
  const { token } = await result.json();
  await page.addInitScript(value => localStorage.setItem("team-chat-token", value), token);
  await page.goto("/");
  await expect(page.getByTestId("active-channel-name")).toBeVisible();
  await focusChat(page);
  return { Authorization: `Bearer ${token}` };
}

test("global skin broadcasts, personal overrides persist and returning to follow restores winter", async ({ page, browser, baseURL }) => {
  test.setTimeout(100_000);
  const adminHeaders = await login(page, E2E_ADMIN);
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
  const member = await context.newPage();
  const credentials = { ...E2E_MEMBER, username: `skin-${Date.now()}` };
  const created = await page.request.post("/api/admin/accounts", { headers: adminHeaders, data: credentials });
  expect(created.ok()).toBeTruthy();
  const { account } = await created.json();
  await login(member, credentials);
  try {
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置" }).click();
    await page.getByRole("button", { name: /外观与体验/ }).click();
    await page.getByRole("button", { name: /主题皮肤/ }).click();
    await page.getByLabel("全站默认主题").selectOption(CHRISTMAS_THEME);
    await page.getByRole("button", { name: "保存外观" }).click();
    const chat = member.locator(".chat-pane");
    await expect(chat).toHaveClass(/snow-caps/);
    await expect(chat).toHaveCSS("background-image", /winter-park.webp/);
    await expect(chat.locator(".chat-head")).toHaveCSS("background-color", "rgb(25, 63, 52)");
    await expect(chat.locator(".skin-snowfall")).toBeVisible();
    await member.getByRole("button", { name: "打开圣经", exact: true }).click();
    await expect(member.locator("#bible-workspace")).toHaveCSS("background-color", "rgb(244, 240, 223)");
    await focusChat(member);
    await member.emulateMedia({ reducedMotion: "reduce" });
    await expect(chat.locator(".skin-snowfall")).toBeHidden();
    await member.emulateMedia({ reducedMotion: "no-preference" });

    await member.getByRole("button", { name: "设置", exact: true }).click();
    await member.getByRole("button", { name: /外观.*主题/ }).click();
    await expect(chat.locator(".skin-snowfall")).toHaveCount(0);
    await member.getByRole("button", { name: "微信绿", exact: true }).click();
    await expect(chat).not.toHaveClass(/snow-caps/);
    await member.reload();
    await focusChat(member);
    await expect(chat.locator(".chat-head")).not.toHaveCSS("background-color", "rgb(25, 63, 52)");
    await member.getByRole("button", { name: "设置", exact: true }).click();
    await member.getByRole("button", { name: /外观.*主题/ }).click();
    await expect(member.getByRole("button", { name: "微信绿" })).toHaveAttribute("aria-pressed", "true");
    await member.getByLabel("允许本机播放飘雪").uncheck();
    await member.getByRole("button", { name: /跟随全站主题/ }).click();
    await expect(chat).toHaveClass(/snow-caps/);
    await member.getByRole("button", { name: "关闭设置" }).click();
    await expect(chat.locator(".skin-snowfall")).toHaveCount(0);
    await member.getByRole("button", { name: "设置", exact: true }).click();
    await member.getByRole("button", { name: /外观.*主题/ }).click();
    await member.getByLabel("允许本机播放飘雪").check();
    await member.getByRole("button", { name: "关闭设置" }).click();
    await page.getByRole("button", { name: "关闭管理" }).click();
    await page.locator(".composer textarea").fill("雪停了，公园的路灯刚亮。");
    await page.getByRole("button", { name: "发送", exact: true }).click();
    await chat.locator(".composer textarea").fill("冬夜好，明天公园见。");
    await member.getByRole("button", { name: "发送", exact: true }).click();
    const bubble = chat.locator(".bubble").filter({ hasText: "冬夜好，明天公园见。" }).last();
    await expect(bubble).toHaveCSS("background-color", "rgb(164, 55, 67)");
    const firstCap = bubble.locator(".bubble-snow-cap");
    await expect(firstCap).toBeVisible();
    const capStyle = await firstCap.getAttribute("style");
    await chat.locator(".composer textarea").fill("好呀！");
    await member.getByRole("button", { name: "发送", exact: true }).click();
    const shortCap = chat.locator(".bubble").filter({ hasText: "好呀！" }).last().locator(".bubble-snow-cap");
    await expect(shortCap).toBeVisible();
    expect(await shortCap.getAttribute("style")).not.toBe(capStyle);
    for (const width of [360, 390, 1280]) {
      await member.setViewportSize({ width, height: 800 });
      const composer = chat.locator(".composer textarea");
      await composer.focus();
      await expect(composer).toBeInViewport();
      await expect(chat.locator(".snow-sheet:visible")).toHaveCount(width <= 760 ? 1 : 2);
      const near = chat.locator(".snow-near");
      const before = await near.evaluate(el => getComputedStyle(el).transform);
      await expect.poll(() => near.evaluate(el => getComputedStyle(el).transform)).not.toBe(before);
      if (width === 390) await member.screenshot({ path: test.info().outputPath("winter-mobile.png") });
      expect(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    }
    await member.screenshot({ path: test.info().outputPath("winter-chat.png") });
    await member.getByRole("button", { name: "打开图书室" }).click();
    await member.getByRole("menuitem", { name: "书架" }).click();
    await expect(member.locator(".book-workspace").first()).toHaveCSS("background-color", "rgb(225, 232, 218)");
    await member.reload();
    await expect(member.locator(".chat-pane")).toHaveClass(/snow-caps/);
    await expect(firstCap).toHaveAttribute("style", capStyle!);
  } finally {
    await page.request.post("/api/admin/appearance", { headers: adminHeaders, data: { defaultTheme: "wechat" } });
    await page.request.delete(`/api/admin/accounts/${account.id}`, { headers: adminHeaders });
    await context.close();
  }
});

test("a custom skin saves its surfaces and effects together with the global selection", async ({ page }) => {
  const headers = await login(page, E2E_ADMIN);
  const previous = await (await page.request.get("/api/settings/appearance")).json();
  try {
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置" }).click();
    await page.getByRole("button", { name: /外观与体验/ }).click();
    await page.getByRole("button", { name: /主题皮肤/ }).click();
    await page.locator(".theme-admin-row").filter({ hasText: "冬夜公园" }).getByRole("button", { name: "编辑" }).click();
    await page.getByPlaceholder("主题名称").fill("park-dusk");
    await page.getByRole("combobox", { name: "字体", exact: true }).selectOption("kai");
    await page.getByLabel("聊天室飘雪").uncheck();
    await page.getByRole("button", { name: "更多颜色" }).click();
    await page.getByLabel(/书架底色/).fill("#e1d8cb");
    await page.getByRole("button", { name: "完成编辑" }).click();
    await page.getByLabel("全站默认主题").selectOption("park-dusk");
    const saved = page.waitForResponse(response => response.url().endsWith("/api/admin/appearance") && response.request().method() === "POST");
    await page.getByRole("button", { name: "保存外观" }).click();
    expect((await saved).ok()).toBeTruthy();
    const current = await (await page.request.get("/api/settings/appearance")).json();
    expect(current.defaultTheme).toBe("park-dusk");
    expect(current.customThemes).toContainEqual(expect.objectContaining({
      id: "park-dusk", palette: expect.objectContaining({ bookshelf: "#e1d8cb" }),
      font: "kai", wallpaper: "winter", snowCaps: true, snowfall: false
    }));
    await page.getByRole("button", { name: "关闭管理" }).click();
    await expect(page.locator(".app-shell")).toHaveCSS("font-family", /KaiTi/);
    await expect(page.locator(".skin-snowfall")).toHaveCount(0);
    const invalid = await page.request.post("/api/admin/appearance", { headers, data: { defaultTheme: "no-such-skin" } });
    expect(invalid.status()).toBe(400);
  } finally {
    await page.request.post("/api/admin/appearance", {
      headers, data: { defaultTheme: previous.defaultTheme, customThemes: previous.customThemes }
    });
  }
});

test("appearance drafts preview across sections and survive a failed save and an unrelated broadcast", async ({ page }) => {
  const headers = await login(page, E2E_ADMIN);
  const previous = await (await page.request.get("/api/settings/appearance")).json();
  const title = "周六读书会";
  const loginTitle = "欢迎回来";
  const admin = page.getByRole("dialog", { name: "管理面板" });
  const preview = admin.getByRole("complementary", { name: "实时预览" });
  const save = admin.getByRole("button", { name: "保存外观" });
  try {
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置" }).click();
    await admin.locator(".admin-modal").screenshot({ path: "output/e2e/admin-directory.png" });
    await admin.getByRole("button", { name: /外观与体验/ }).click();
    await expect(save).toBeDisabled();
    await admin.getByLabel("浏览器标签页标题").fill(title);
    await expect(preview.locator(".preview-browser-bar")).toHaveText(title);
    await admin.getByRole("button", { name: "登录页", exact: true }).click();
    await admin.getByLabel("登录页标题").fill(loginTitle);
    await expect(preview.locator(".appearance-login-card b")).toHaveText(loginTitle);

    const posted = await page.request.post("/api/admin/appearance", { headers, data: { musicPanelFontSize: 27 } });
    expect(posted.ok()).toBeTruthy();
    await admin.getByRole("button", { name: "聊天室外观" }).click();
    await expect(preview.locator(".music-sample")).toHaveCSS("font-size", "27px");
    await admin.getByRole("button", { name: "品牌与标签页" }).click();
    await expect(admin.getByLabel("浏览器标签页标题")).toHaveValue(title);

    await admin.getByRole("button", { name: "主题皮肤" }).click();
    await admin.getByLabel("全站默认主题").selectOption(CHRISTMAS_THEME);
    await expect(preview.locator(".mock-history")).toHaveCSS("background-image", /winter-park.webp/);
    await expect(preview.locator(".bubble-snow-cap")).toHaveCount(2);
    await admin.locator(".admin-modal").screenshot({ path: "output/e2e/admin-themes.png" });
    for (const width of [360, 390]) {
      await page.setViewportSize({ width, height: 800 });
      await admin.getByRole("button", { name: "查看预览" }).click();
      await expect(preview).toBeInViewport();
      await preview.getByRole("button", { name: "手机预览" }).click();
      await expect(preview.locator(".preview-window")).toHaveClass(/phone/);
      expect(await admin.locator(".admin-body").evaluate(el => el.scrollWidth <= el.clientWidth)).toBeTruthy();
      await admin.locator(".admin-modal").screenshot({ path: `output/e2e/admin-preview-${width}.png` });
      await admin.getByRole("button", { name: "返回编辑" }).click();
      await expect(admin.getByLabel("全站默认主题")).toHaveValue(CHRISTMAS_THEME);
    }
    page.once("dialog", dialog => dialog.dismiss());
    await admin.getByRole("button", { name: "返回上一级" }).click();
    await expect(admin.getByRole("navigation", { name: "外观设置分区" })).toBeVisible();

    await page.route("**/api/admin/appearance", route => route.fulfill({
      status: 503, json: { message: "暂时无法保存" }
    }), { times: 1 });
    await save.click();
    await expect(admin.getByRole("status")).toContainText("暂时无法保存");
    const saving = page.waitForRequest(req => req.method() === "POST" && req.url().endsWith("/api/admin/appearance"));
    await save.click();
    expect((await saving).postDataJSON()).toEqual({ appTitle: title, loginTitle, defaultTheme: CHRISTMAS_THEME });
    await expect(save).toBeDisabled();
    const current = await (await page.request.get("/api/settings/appearance")).json();
    expect(current).toMatchObject({ appTitle: title, loginTitle, defaultTheme: CHRISTMAS_THEME, musicPanelFontSize: 27 });
  } finally {
    await page.request.post("/api/admin/appearance", { headers, data: {
      appTitle: previous.appTitle, loginTitle: previous.loginTitle, defaultTheme: previous.defaultTheme,
      musicPanelFontSize: previous.musicPanelFontSize
    } });
  }
});
