import { expect, test, type Page } from "@playwright/test";
import { CHRISTMAS_THEME, OLD_TOWN_WINTER_THEME, SUNNY_WINTER_THEME } from "../../src/shared/themes.js";
import { E2E_ADMIN, E2E_CHANNELS, E2E_MEMBER } from "../seed-data.js";
import { focusChat, prepareChatLogin } from "../helpers/chat.js";

async function login(page: Page, credentials: { username: string; password: string }) {
  const token = await prepareChatLogin(page, credentials);
  await page.goto("/");
  await expect(page.getByTestId("active-channel-name")).toBeVisible();
  await focusChat(page);
  return { Authorization: `Bearer ${token}` };
}

let restoreGlobalSkin: (() => Promise<void>) | undefined;
test.afterEach(async () => {
  const restore = restoreGlobalSkin;
  restoreGlobalSkin = undefined;
  await restore?.();
});

test("global skin broadcasts, personal overrides persist and returning to follow restores winter", async ({ page, browser, baseURL }) => {
  test.setTimeout(100_000);
  const adminHeaders = await login(page, E2E_ADMIN);
  const previous = await page.request.get("/api/settings/appearance");
  await expect(previous).toBeOK();
  const { defaultTheme, winterTowerSymbol } = await previous.json();
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 }, timezoneId: "America/New_York" });
  try {
    const member = await context.newPage();
    const credentials = { ...E2E_MEMBER, username: `skin-${Date.now()}` };
    const created = await page.request.post("/api/admin/accounts", { headers: adminHeaders, data: credentials });
    await expect(created).toBeOK();
    const { account } = await created.json();
    // Restore shared fixtures in the separate teardown budget, even when the browser test times out.
    restoreGlobalSkin = async () => {
      const results = await Promise.allSettled([
        page.request.post("/api/admin/appearance", { headers: adminHeaders, data: { defaultTheme, winterTowerSymbol } })
          .then(response => expect(response).toBeOK()),
        page.request.delete(`/api/admin/accounts/${account.id}`, { headers: adminHeaders })
          .then(response => expect(response).toBeOK())
      ]);
      const failures = results.filter(result => result.status === "rejected");
      if (failures.length) throw new AggregateError(failures.map(result => result.reason), "Theme fixture cleanup failed");
    };
    await login(member, credentials);
    const originalChatFont = await member.locator(".app-shell").evaluate(el => getComputedStyle(el).fontFamily);
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置" }).click();
    await page.getByRole("button", { name: /外观与体验/ }).click();
    await page.getByRole("button", { name: /壁纸与皮肤/ }).click();
    await page.getByLabel("全站默认皮肤").selectOption(CHRISTMAS_THEME);
    await page.getByRole("button", { name: "保存外观" }).click();
    const originalChannelName = await member.getByTestId("active-channel-name").innerText();
    const chat = member.locator(".chat-pane");
    await expect(chat).toHaveClass(/snow-caps/);
    await expect(member.locator(".app-shell")).toHaveCSS("font-family", originalChatFont);
    await expect(chat).toHaveCSS("background-image", /winter-christmas-park.webp/);
    await page.getByLabel("冬夜公园 · 塔顶灯饰").selectOption("star");
    await page.getByRole("button", { name: "保存外观" }).click();
    await expect(chat).toHaveCSS("background-image", /winter-christmas-park.webp/);
    await expect(chat.locator(".winter-wallpaper-motion")).toHaveAttribute("data-symbol", "star");
    expect((await (await page.request.get("/api/settings/appearance")).json()).winterTowerSymbol).toBe("star");
    await member.reload();
    await expect(member.getByTestId("active-channel-name")).toHaveText(originalChannelName);
    await focusChat(member);
    await expect(chat.locator(".winter-wallpaper-motion")).toHaveAttribute("data-symbol", "star");
    await page.getByLabel("冬夜公园 · 塔顶灯饰").selectOption("cross");
    await page.getByRole("button", { name: "保存外观" }).click();
    await expect(chat).toHaveCSS("background-image", /winter-christmas-park.webp/);
    await expect(chat.locator(".winter-wallpaper-motion")).toHaveAttribute("data-symbol", "cross");
    const clocks = chat.locator(".winter-tower-clock");
    await expect(clocks).toHaveCount(2);
    await expect.poll(() => clocks.evaluateAll(elements => {
      const labels = elements.map(el => el.getAttribute("data-beijing-time"));
      const now = new Date(Date.now() + 8 * 3600000).toISOString().slice(11, 19);
      return labels.every(label => label === now);
    })).toBeTruthy();
    const clockHands = clocks.first().locator(".clock-second");
    const initialSecondAngle = await clockHands.getAttribute("transform");
    await expect.poll(() => clockHands.getAttribute("transform")).not.toBe(initialSecondAngle);
    const handAngles = await clocks.first().evaluate(el => ({
      label: el.getAttribute("data-beijing-time")!,
      hour: el.querySelector(".clock-hour")!.getAttribute("transform"),
      minute: el.querySelector(".clock-minute")!.getAttribute("transform"),
      second: el.querySelector(".clock-second")!.getAttribute("transform")
    }));
    const [hour, minute, second] = handAngles.label.split(":").map(Number);
    expect(handAngles.hour).toBe(`rotate(${hour % 12 * 30 + minute / 2 + second / 120} 50 50)`);
    expect(handAngles.minute).toBe(`rotate(${minute * 6 + second / 10} 50 50)`);
    expect(handAngles.second).toBe(`rotate(${second * 6} 50 50)`);
    const initialClockTime = await clocks.first().getAttribute("data-beijing-time");
    await expect.poll(() => clocks.first().getAttribute("data-beijing-time")).not.toBe(initialClockTime);
    await expect(chat.locator(".chat-head")).toHaveCSS("background-color", "rgb(25, 63, 52)");
    await expect(chat.locator(".skin-snowfall")).toBeVisible();
    await member.getByRole("button", { name: "打开圣经", exact: true }).click();
    await expect(member.locator("#bible-workspace")).toHaveCSS("background-color", "rgb(244, 240, 223)");
    await focusChat(member);
    await member.emulateMedia({ reducedMotion: "reduce" });
    await expect(chat.locator(".skin-snowfall")).toBeHidden();
    await expect(chat.locator(".winter-tree-light").first()).toBeHidden();
    await expect(chat.locator(".winter-tower-clock").first()).toBeVisible();
    await member.emulateMedia({ reducedMotion: "no-preference" });

    await member.getByRole("button", { name: "设置", exact: true }).click();
    await member.getByRole("button", { name: /外观.*主题/ }).click();
    await expect(member.locator(".theme-tile.winter-tile b")).toHaveCSS("font-family", originalChatFont);
    await expect(chat.locator(".skin-snowfall")).toHaveCount(0);
    await member.getByRole("button", { name: "微信绿", exact: true }).click();
    await expect(chat).not.toHaveClass(/snow-caps/);
    await member.reload();
    await expect(member.getByTestId("active-channel-name")).toHaveText(originalChannelName);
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
    await expect(bubble.locator(".message-text")).toHaveCSS("font-family", originalChatFont);
    await expect(bubble).toHaveCSS("background-image", /^linear-gradient/);
    const firstCap = bubble.locator(".bubble-snow-cap");
    await expect(firstCap).toBeVisible();
    const capStyle = await firstCap.getAttribute("style");
    await expect(firstCap).toHaveCSS("background-image", /snow-drift-/);
    await expect(firstCap.locator("svg")).toHaveCount(0);
    await chat.locator(".composer textarea").fill("好呀！");
    await member.getByRole("button", { name: "发送", exact: true }).click();
    const shortCap = chat.locator(".bubble").filter({ hasText: "好呀！" }).last().locator(".bubble-snow-cap");
    await expect(shortCap).toBeVisible();
    for (const cap of [firstCap, shortCap]) {
      const geometry = await cap.evaluate(el => {
        const snow = el.getBoundingClientRect();
        const bubble = el.parentElement!.getBoundingClientRect();
        return { top: snow.top - bubble.top, bottom: snow.bottom - bubble.top, width: snow.width / bubble.width };
      });
      expect(geometry.top).toBeLessThan(-4);
      expect(geometry.bottom).toBeGreaterThan(2);
      expect(geometry.width).toBeGreaterThan(.4);
      expect(geometry.width).toBeLessThan(.96);
      await expect(cap).toHaveCSS("mask-image", "none");
      await expect(cap).toHaveCSS("background-repeat", "no-repeat");
    }
    expect(await shortCap.getAttribute("style")).not.toBe(capStyle);
    const paper = chat.locator(".bubble").filter({ hasText: "雪停了，公园的路灯刚亮。" }).last();
    await expect(paper).toHaveCSS("background-color", "rgb(221, 200, 166)");
    await expect(paper).toHaveCSS("background-image", /^linear-gradient/);
    await expect(chat.locator(".winter-ornaments")).toHaveCount(0);
    const bulb = chat.locator(".winter-tree-light").first();
    const initialGlow = await bulb.evaluate(el => getComputedStyle(el).opacity);
    await expect.poll(() => bulb.evaluate(el => getComputedStyle(el).opacity)).not.toBe(initialGlow);
    await expect(chat.locator(".winter-scene-patch")).toHaveCount(0);
    const glowRange = await bulb.evaluate(el => {
      const animation = el.getAnimations()[0];
      const timing = animation.effect!.getTiming();
      const originalTime = animation.currentTime;
      animation.pause();
      animation.currentTime = Number(timing.delay);
      const dim = Number(getComputedStyle(el).opacity);
      animation.currentTime = Number(timing.delay) + Number(timing.duration) * .25;
      const bright = Number(getComputedStyle(el).opacity);
      animation.currentTime = originalTime;
      animation.play();
      return bright - dim;
    });
    expect(glowRange).toBeGreaterThan(.8);
    for (const tree of ["pine", "sycamore"]) {
      const colors = await chat.locator(`.winter-tree-light[data-tree="${tree}"]`).first().evaluate(el => {
        const animations = el.getAnimations({ subtree: true });
        const times = animations.map(animation => animation.currentTime);
        const sample = (phase: number) => {
          animations.forEach(animation => {
            animation.pause();
            const timing = animation.effect!.getTiming();
            const duration = Number(timing.duration);
            const delay = Number(timing.delay);
            // Negative delays stagger bulbs; sample an active iteration, never
            // a negative currentTime where fill:none exposes both base layers.
            const iteration = Math.ceil(Math.max(0, -delay) / duration);
            animation.currentTime = delay + duration * (iteration + phase);
          });
          return [".winter-light-red", ".winter-light-green"].map(selector => {
            const style = getComputedStyle(el.querySelector(selector)!);
            return { opacity: Number(style.opacity), color: style.backgroundImage };
          });
        };
        const redPhase = sample(.25);
        const greenPhase = sample(.65);
        animations.forEach((animation, index) => { animation.currentTime = times[index]; animation.play(); });
        return { redPhase, greenPhase };
      });
      expect(colors.redPhase[0].opacity).toBe(1);
      expect(colors.redPhase[1].opacity).toBe(0);
      expect(colors.greenPhase[0].opacity).toBe(0);
      expect(colors.greenPhase[1].opacity).toBe(1);
      expect(colors.redPhase[0].color).toContain("255, 64, 56");
      expect(colors.greenPhase[1].color).toContain("86, 255, 114");
    }
    await member.evaluate(() => window.dispatchEvent(new Event("pagehide")));
    await expect(chat.locator(".snow-sheet, .winter-scene-plane")).toHaveCount(0);
    await member.evaluate(() => window.dispatchEvent(new Event("pageshow")));
    await expect(chat.locator(".winter-scene-plane")).toHaveCount(1);
    for (const width of [360, 390, 1280]) {
      await member.setViewportSize({ width, height: 800 });
      await expect(chat.locator(".winter-wallpaper-motion")).toHaveAttribute("data-orientation", width < 800 ? "portrait" : "landscape");
      await expect(chat).toHaveCSS("background-image", width < 800 ? /winter-christmas-park-portrait.webp/ : /winter-christmas-park.webp/);
      await expect(clocks.first()).toBeInViewport();
      await expect(clocks.nth(1)).toBeInViewport();
      const composer = chat.locator(".composer textarea");
      await expect(composer).toHaveCSS("font-family", originalChatFont);
      await composer.focus();
      await expect(composer).toBeInViewport();
      await expect(chat.locator(".snow-sheet:visible")).toHaveCount(2);
      const visibleBulbs = await chat.locator(".winter-tree-light").evaluateAll(lights =>
        lights.filter(light => {
          const rect = light.getBoundingClientRect();
          return rect.right > 0 && rect.left < innerWidth && rect.bottom > 0 && rect.top < innerHeight;
        }).length
      );
      expect(visibleBulbs).toBeGreaterThan(0);
      const near = chat.locator(".snow-near");
      const before = await near.evaluate(el => getComputedStyle(el).transform);
      await expect.poll(() => near.evaluate(el => getComputedStyle(el).transform)).not.toBe(before);
      const registration = await chat.evaluate(el => {
        const pane = el.getBoundingClientRect();
        const plane = el.querySelector(".winter-scene-plane")!.getBoundingClientRect();
        const position = getComputedStyle(el).getPropertyValue("--wallpaper-position").trim().split(/\s+/)[0];
        const focus = position.endsWith("%") ? parseFloat(position) / 100 : .5;
        const portrait = el.querySelector(".winter-wallpaper-motion")!.getAttribute("data-orientation") === "portrait";
        const nativeWidth = portrait ? 1024 : 1536;
        const nativeHeight = portrait ? 1536 : 1024;
        const scale = Math.max(pane.width / nativeWidth, pane.height / nativeHeight);
        return {
          scaleError: Math.abs(plane.width / nativeWidth - scale),
          xError: Math.abs(plane.left - pane.left - (pane.width - nativeWidth * scale) * focus),
          yError: Math.abs(plane.top - pane.top - (pane.height - nativeHeight * scale) / 2)
        };
      });
      expect(registration.scaleError).toBeLessThan(.001);
      expect(registration.xError).toBeLessThan(1);
      expect(registration.yError).toBeLessThan(1);
      const outline = await chat.locator(".composer-glow-shell").evaluate(el => {
        const field = el.querySelector("textarea")!;
        const frame = el.querySelector(".message-box-decoration-segment")!;
        return { field: parseFloat(getComputedStyle(field).borderTopLeftRadius), frame: Number(frame.getAttribute("rx")) + 1 };
      });
      expect(outline.frame).toBe(outline.field);
      const alignment = await chat.locator(".composer-main").evaluate(el => {
        const field = el.querySelector("textarea")!.getBoundingClientRect();
        return [...el.querySelectorAll(".composer-edge-btn")].map(button => {
          const icon = button.querySelector("svg")!.getBoundingClientRect();
          return Math.abs(icon.top + icon.height / 2 - field.top - field.height / 2);
        });
      });
      expect(Math.max(...alignment)).toBeLessThan(1);
      const padding = await chat.locator(".composer").evaluate(el => {
        const style = getComputedStyle(el);
        return Math.abs(parseFloat(style.paddingTop) - parseFloat(style.paddingBottom));
      });
      expect(padding).toBeLessThanOrEqual(1);
      if (width === 390) {
        await page.request.post("/api/admin/appearance", { headers: adminHeaders, data: { winterTowerSymbol: "star" } });
        await expect(chat).toHaveCSS("background-image", /winter-christmas-park-portrait.webp/);
        await expect(clocks).toHaveCount(2);
        const star = chat.locator('.winter-tower-symbol[data-symbol="star"] polygon');
        await expect(star).toHaveAttribute("fill", "#862632");
        await expect(chat.locator('.winter-tower-symbol[data-symbol="star"] path')).toHaveCount(0);
        await member.screenshot({ path: test.info().outputPath("winter-star-mobile.png") });
        await page.request.post("/api/admin/appearance", { headers: adminHeaders, data: { winterTowerSymbol: "cross" } });
        await expect(chat).toHaveCSS("background-image", /winter-christmas-park-portrait.webp/);
        await composer.blur();
        await member.screenshot({ path: test.info().outputPath("winter-mobile.png") });
        await member.getByRole("button", { name: "频道", exact: true }).click();
        await expect(member.locator(".christmas-channel-banner")).toBeInViewport({ ratio: 1 });
        await member.screenshot({ path: test.info().outputPath("christmas-channels-mobile.png") });
        await member.getByRole("button", { name: "关闭频道", exact: true }).click();
      }
      expect(await member.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBeTruthy();
    }
    await expect(member.locator(".christmas-channel-banner")).toBeVisible();
    await member.screenshot({ path: test.info().outputPath("winter-chat.png") });
    // Handwritten ink should remain uncovered on both sender and receiver.
    await member.getByRole("button", { name: "更多功能", exact: true }).click();
    await member.getByRole("button", { name: "手写", exact: true }).click();
    const handwriting = member.getByRole("dialog", { name: "逐字手写" });
    const canvas = handwriting.getByLabel("当前手写字格");
    const box = await canvas.boundingBox();
    if (!box) throw new Error("Handwriting canvas is not visible");
    await member.mouse.move(box.x + box.width * .2, box.y + box.height * .5);
    await member.mouse.down();
    await member.mouse.move(box.x + box.width * .8, box.y + box.height * .5, { steps: 10 });
    await member.mouse.up();
    await handwriting.getByRole("button", { name: "发送", exact: true }).click();
    await expect(handwriting).toBeHidden();
    for (const viewer of [page, member]) {
      const ink = viewer.locator(".handwriting-bubble").last();
      await expect(ink).toBeVisible();
      await expect(ink.locator(".bubble-snow-cap")).toHaveCount(0);
    }
    // A channel change keeps the seasonal selection treatment and working input.
    const otherChannel = member.locator(".channel-row-wrap").filter({ hasNot: member.locator(".active") }).first();
    const channelName = await otherChannel.locator(".channel-row-label").innerText();
    await otherChannel.locator(".channel-row").click();
    await expect(member.getByTestId("active-channel-name")).toHaveText(channelName);
    await expect(member.locator(".channel-row-wrap").filter({ has: member.getByText(channelName, { exact: true }) })).toHaveClass(/active/);

    await member.locator(".channel-row-wrap").filter({ hasText: originalChannelName }).locator(".channel-row").click();
    await member.getByRole("button", { name: "打开图书室" }).click();
    await member.getByRole("menuitem", { name: "书架" }).click();
    await expect(member.locator(".book-workspace").first()).toHaveCSS("background-color", "rgb(225, 232, 218)");
    await member.reload();
    await expect(member.locator(".chat-pane")).toHaveClass(/snow-caps/);
    await expect(firstCap).toHaveAttribute("style", capStyle!);
  } finally {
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
    await page.getByRole("button", { name: /壁纸与皮肤/ }).click();
    await page.locator(".theme-admin-row").filter({ hasText: "冬夜公园" }).getByRole("button", { name: "编辑" }).click();
    await page.getByPlaceholder("主题名称").fill("park-dusk");
    await page.getByRole("combobox", { name: "字体", exact: true }).selectOption("kai");
    await page.getByLabel("聊天室飘雪").uncheck();
    await page.getByRole("button", { name: "更多颜色" }).click();
    await page.getByLabel(/书架底色/).fill("#e1d8cb");
    await page.getByRole("button", { name: "完成编辑" }).click();
    await page.getByLabel("全站默认皮肤").selectOption("park-dusk");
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
    await expect(await page.request.post("/api/admin/appearance", { headers, data: { defaultTheme: "wechat" } })).toBeOK();
    await page.setViewportSize({ width: 1280, height: 840 });
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置" }).click();
    await admin.locator(".admin-modal").screenshot({ path: "output/e2e/admin-directory.png" });
    await admin.getByRole("button", { name: /外观与体验/ }).click();
    await expect(save).toBeDisabled();
    await admin.getByRole("button", { name: "其他", exact: true }).click();
    await admin.getByRole("button", { name: "品牌与标签页" }).click();
    await admin.getByLabel("浏览器标签页标题").fill(title);
    await expect(preview.locator(".preview-browser-bar")).toHaveText(title);
    await admin.getByRole("button", { name: "登录页", exact: true }).click();
    await admin.getByLabel("登录页标题").fill(loginTitle);
    await expect(preview.locator(".appearance-login-card b")).toHaveText(loginTitle);

    const posted = await page.request.post("/api/admin/appearance", { headers, data: { musicPanelFontSize: 27 } });
    expect(posted.ok()).toBeTruthy();
    await admin.getByRole("button", { name: "其他", exact: true }).click();
    await expect(preview.locator(".music-sample")).toHaveCSS("font-size", "27px");
    await admin.getByRole("button", { name: "品牌与标签页" }).click();
    await expect(admin.getByLabel("浏览器标签页标题")).toHaveValue(title);

    await admin.getByRole("button", { name: "壁纸与皮肤" }).click();
    await admin.getByLabel("全站默认皮肤").selectOption(CHRISTMAS_THEME);
    await expect(preview.locator(".mock-history")).toHaveCSS("background-image", /winter-christmas-park\.webp/);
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
      await expect(admin.getByLabel("全站默认皮肤")).toHaveValue(CHRISTMAS_THEME);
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
    await expect(await page.request.post("/api/admin/appearance", { headers, data: {
      appTitle: previous.appTitle, loginTitle: previous.loginTitle, defaultTheme: previous.defaultTheme,
      musicPanelFontSize: previous.musicPanelFontSize
    } })).toBeOK();
  }
});

test("saved winter panorama keeps clocks and lights attached while scrolling", async ({ page }) => {
  const adminHeaders = await login(page, E2E_ADMIN);
  try {
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置" }).click();
    await page.getByRole("button", { name: /外观与体验/ }).click();
    await page.getByRole("button", { name: /壁纸与皮肤/ }).click();
    await page.getByLabel("全站默认皮肤").selectOption(CHRISTMAS_THEME);
    await page.getByRole("combobox", { name: "壁纸显示方式", exact: true }).selectOption("pan");
    await page.getByRole("button", { name: "保存外观" }).click();
    await expect.poll(async () => (await (await page.request.get("/api/settings/appearance")).json()).wallpaperFit).toBe("pan");
    await page.getByRole("button", { name: "关闭管理" }).click();
    await page.locator(".channel-row-wrap").filter({ hasText: "性能基线频道" }).locator(".channel-row").click();
    const chat = page.locator(".chat-pane");
    const painting = chat.locator(".wallpaper-pan-background.ready");
    const plane = chat.locator(".winter-scene-plane");
    await expect(painting).toBeVisible();
    await expect(plane).toBeVisible();
    const registrationError = () => chat.evaluate(el => {
      const image = el.querySelector(".wallpaper-pan-background")!.getBoundingClientRect();
      const effects = el.querySelector(".winter-scene-plane")!.getBoundingClientRect();
      return Math.max(Math.abs(image.left - effects.left), Math.abs(image.top - effects.top),
        Math.abs(image.width - effects.width), Math.abs(image.height - effects.height));
    });
    await expect.poll(registrationError).toBeLessThan(1);
    const before = await plane.evaluate(el => el.getBoundingClientRect().left);
    const scroller = chat.locator(".messages-scroll");
    await expect.poll(() => scroller.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(200);
    await scroller.hover();
    await page.mouse.wheel(0, -200);
    await page.mouse.wheel(0, -400);
    await expect.poll(() => plane.evaluate(el => el.getBoundingClientRect().left)).not.toBe(before);
    await expect.poll(registrationError).toBeLessThan(1);
    await expect(chat.locator(".winter-tower-clock")).toHaveCount(2);
    await page.reload();
    await focusChat(page);
    await expect(painting).toBeVisible();
    await expect.poll(registrationError).toBeLessThan(1);
  } finally {
    await page.request.post("/api/admin/appearance", { headers: adminHeaders,
      data: { defaultTheme: "wechat", wallpaperSource: null, wallpaperFit: "cover" } });
  }
});

for (const theme of [
  { id: SUNNY_WINTER_THEME, name: "晴朗冬日 · 二七塔雪霁", wallpaper: "winter-sunny", bubble: "rgb(204, 234, 255)", sunlight: true, message: "雪停了，去公园晒晒太阳吧。" },
  { id: OLD_TOWN_WINTER_THEME, name: "晴朗冬日 · 老城暖阳", wallpaper: "winter-old-town", bubble: "rgb(245, 223, 194)", sunlight: false, message: "今天太阳正好，骑车去老城转转。" }
]) {
  test(`${theme.name} keeps its panorama and both clocks registered on desktop and phones`, async ({ page }) => {
    test.setTimeout(65_000);
    const headers = await login(page, E2E_ADMIN);
    const chat = page.locator(".chat-pane");
    const painting = chat.locator(".wallpaper-pan-background.ready");
    const clocks = chat.locator(".winter-tower-clock");
    const registration = () => chat.evaluate(el => {
      const image = el.querySelector(".wallpaper-pan-background.ready")?.getBoundingClientRect();
      const plane = el.querySelector(".winter-scene-plane")?.getBoundingClientRect();
      // Changing the initial focus on rotation remounts the overlay after the image is ready.
      if (!image || !plane) return Infinity;
      const scale = image.width / 1536;
      return Math.max(Math.abs(image.left - plane.left), Math.abs(image.width - plane.width),
        Math.abs(image.top + (image.height - 1024 * scale) / 2 - plane.top));
    });
    try {
      await page.getByRole("button", { name: "设置", exact: true }).click();
      await page.getByRole("button", { name: /外观.*主题/ }).click();
      await page.getByRole("button", { name: theme.name }).click();
      await expect(page.locator(".app-shell")).toHaveAttribute("data-skin", theme.id);
      await page.reload();
      await focusChat(page);
      await expect(painting).toHaveAttribute("src", new RegExp(theme.wallpaper));
      await expect(chat.locator(".winter-sunlight")).toHaveCount(theme.sunlight ? 1 : 0);
      await expect(chat.locator(".winter-tree-light, .winter-tower-symbol, .skin-snowfall")).toHaveCount(0);
      await expect(clocks).toHaveCount(2);
      await page.locator(".channel-row-wrap").filter({ hasText: E2E_CHANNELS.secondary }).locator(".channel-row").click();
      await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.secondary);
      await page.locator(".composer textarea").fill(theme.message);
      await page.getByRole("button", { name: "发送", exact: true }).click();
      await expect(chat.locator(".bubble").filter({ hasText: theme.message }).last()).toHaveCSS("background-color", theme.bubble);
      for (const [width, height] of [[1280, 800], [360, 800], [390, 844]]) {
        await page.setViewportSize({ width, height });
        if (width < 500) await expect(page.locator(".channel-pane")).not.toBeInViewport();
        await expect(painting).toHaveAttribute("src", new RegExp(theme.wallpaper));
        await expect.poll(registration).toBeLessThan(1);
        await expect(chat.locator(".composer textarea")).toBeInViewport();
        await expect(clocks.first()).toBeInViewport();
        await expect(clocks.last()).toBeInViewport();
        await page.screenshot({ path: `output/e2e/${theme.wallpaper}-${width}.png` });
      }
      await page.setViewportSize({ width: 1280, height: 800 });
      await focusChat(page);
      await page.locator(".channel-row-wrap").filter({ hasText: "性能基线频道" }).locator(".channel-row").click();
      await page.setViewportSize({ width: 390, height: 844 });
      const scroller = chat.locator(".messages-scroll");
      await expect.poll(() => scroller.evaluate(el => el.scrollHeight - el.clientHeight)).toBeGreaterThan(200);
      await expect.poll(registration).toBeLessThan(1);
      const left = () => painting.evaluate(el => el.getBoundingClientRect().left);
      const before = await left();
      await scroller.hover();
      await page.mouse.wheel(0, -400);
      await expect.poll(left).not.toBe(before);
      await expect.poll(registration).toBeLessThan(1);
    } finally {
      await expect(await page.request.patch("/api/me/preferences", { headers, data: { theme: "@global" } })).toBeOK();
    }
  });
}

test("a portable theme can be exported, changed, previewed and installed without changing the application", async ({ page }) => {
  test.setTimeout(90_000);
  const { default: JSZip } = await import("jszip");
  const { readFile } = await import("node:fs/promises");
  const headers = await login(page, E2E_ADMIN);
  const previous = await (await page.request.get("/api/settings/appearance")).json();
  try {
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置" }).click();
    await page.getByRole("button", { name: /外观与体验/ }).click();
    await page.getByRole("button", { name: /壁纸与皮肤/ }).click();
    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      await expect(page.getByRole("button", { name: "上传主题包" })).toBeVisible();
      expect(await page.locator(".theme-admin-row").evaluateAll(rows => rows.every(row => row.scrollWidth <= row.clientWidth + 1))).toBe(true);
    }
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: /导出主题包.*冬夜公园/ }).click();
    const zip = await JSZip.loadAsync(await readFile(await (await download).path()));
    const manifest = JSON.parse(await zip.file("theme.json")!.async("text"));
    manifest.name = "花园试装";
    manifest.id = "garden";
    const art = manifest.resources;
    delete art.chrome;
    art.capStyle = { align: "center", width: 80, height: 12 };
    art.bubble = { radius: 17, mineEnd: "#824384", shadow: true };
    for (const scene of [art.landscape, art.portrait]) {
      scene.layers = [{ image: art.caps[0], x: 600, y: 400, width: 140, height: 20, motion: "float" }];
    }
    zip.file("theme.json", JSON.stringify(manifest));
    const buffer = await zip.generateAsync({ type: "nodebuffer" });
    await page.getByLabel("选择主题包").setInputFiles({ name: "garden.zip", mimeType: "application/zip", buffer });
    await expect(page.getByLabel("主题名称")).toHaveValue("花园试装");
    await expect(page.locator(".mock-history .art-layer")).toHaveAttribute("data-motion", "float");
    await expect(page.locator(".mock-history .message-row.mine .bubble").first()).toHaveCSS("border-radius", "17px");
    expect((await (await page.request.get("/api/settings/appearance")).json()).customThemes).toEqual(previous.customThemes);
    await page.getByRole("button", { name: "完成编辑" }).click();
    await page.getByLabel("全站默认皮肤").selectOption("garden");
    const saved = page.waitForResponse(response => response.url().endsWith("/api/admin/appearance") && response.request().method() === "POST");
    await page.getByRole("button", { name: "保存外观" }).click();
    expect((await saved).status()).toBe(200);
    await page.reload();
    await expect(page.locator(".app-shell")).toHaveAttribute("data-skin", "garden");
    await expect(page.locator(".chat-pane")).toHaveCSS("background-image", /api\/theme-assets/);
    await expect(page.locator(".art-layer img")).toHaveJSProperty("complete", true);
    await expect.poll(() => page.locator(".art-layer img").evaluate(el => (el as HTMLImageElement).naturalWidth)).toBeGreaterThan(0);
    await page.locator(".composer textarea").fill("来自主题包");
    await page.getByRole("button", { name: "发送", exact: true }).click();
    const bubble = page.locator(".bubble").filter({ hasText: "来自主题包" }).last();
    await expect(bubble).toHaveCSS("border-radius", "17px");
    await expect(bubble).toHaveCSS("background-image", /linear-gradient/);
    await expect(bubble.locator(".bubble-snow-cap")).toHaveCSS("background-image", /api\/theme-assets/);
    await expect(bubble.locator(".bubble-snow-cap")).toHaveCSS("height", "12px");
    await expect(page.locator(".art-layer img")).toHaveCSS("animation-name", /art-float/);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await expect(page.locator(".art-layer img")).toHaveCSS("animation-name", "none");
  } finally {
    await page.request.post("/api/admin/appearance", {
      headers, data: { defaultTheme: previous.defaultTheme, customThemes: previous.customThemes }
    });
  }
});

test("global and personal wallpapers have independent sources and matching live previews", async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const headers = await login(page, E2E_ADMIN);
  const before = await (await page.request.get("/api/settings/appearance")).json();
  const context = await browser.newContext({ baseURL, viewport: { width: 1280, height: 800 } });
  const member = await context.newPage();
  const { readFile } = await import("node:fs/promises");
  const fixture = await readFile("public/themes/christmas/winter-christmas-park.webp");
  const credentials = { ...E2E_MEMBER, username: `wallpaper-${Date.now()}` };
  const created = await page.request.post("/api/admin/accounts", { headers, data: credentials });
  await expect(created).toBeOK();
  const { account } = await created.json();
  const memberHeaders = await login(member, credentials);
  let imageId: string | undefined;
  try {
    const upload = await member.request.post("/api/wallpapers", { headers: memberHeaders, multipart: {
      file: { name: "shared-studio.webp", mimeType: "image/webp", buffer: fixture }
    } });
    await expect(upload).toBeOK();
    const { image } = await upload.json();
    imageId = image.id;
    const imagePath = `/backgrounds/${image.fileName}`;
    const chat = member.locator(".chat-pane");
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
    await page.getByRole("menuitem", { name: "系统设置" }).click();
    await page.getByRole("button", { name: /外观与体验/ }).click();
    const preview = page.getByRole("complementary", { name: "实时预览" });
    const skins = page.getByLabel("全站默认皮肤");
    const source = page.getByLabel("壁纸来源");
    await expect(skins.locator("option").filter({ hasText: /竹影|纸墨|夜航/ })).toHaveCount(0);
    await skins.selectOption(CHRISTMAS_THEME);
    await expect(page.getByLabel("冬夜公园 · 塔顶灯饰")).toBeVisible();
    await expect(preview.locator(".mock-history")).toHaveCSS("background-image", /winter-christmas-park/);
    await expect(preview.locator(".message-row.mine .bubble").first()).toHaveCSS("border-radius", "6px");
    await expect(preview.locator(".message-row.mine .bubble").first()).toHaveCSS("padding", "9px 11px");
    await skins.selectOption("wechat");
    await expect(page.getByLabel("冬夜公园 · 塔顶灯饰")).toHaveCount(0);
    await expect(page.getByLabel("壁纸显示方式")).toHaveCount(0);
    await expect(preview.locator(".mock-history")).toHaveCSS("--wallpaper-image", "none");
    await expect(preview.locator(".message-row.mine .bubble").first()).toHaveCSS("background-image", "none");

    await source.selectOption("image");
    await page.getByRole("button", { name: "选择全站壁纸", exact: true }).click();
    await page.locator(`.appearance-image-card:has(img[src="${imagePath}"])`).click();
    await page.getByRole("button", { name: "关闭图片选择" }).click();
    await page.getByLabel("壁纸显示方式").selectOption("pan");
    await page.getByLabel("壁纸初始画面中心").fill("0.38");
    await page.getByLabel("壁纸初始方向").selectOption("right");
    const painting = preview.locator(".wallpaper-pan-background.ready");
    const left = () => painting.evaluate(el => el.getBoundingClientRect().left);
    await expect(painting).toBeVisible();
    const initialLeft = await left();
    await preview.getByLabel("示例消息").evaluate(el => { el.scrollTop = el.scrollHeight; });
    await expect.poll(left).not.toBe(initialLeft);
    await page.getByRole("button", { name: "保存外观" }).click();
    await expect(chat.locator(".wallpaper-pan-background")).toHaveAttribute("src", imagePath);

    await member.getByRole("button", { name: "设置", exact: true }).click();
    await member.getByRole("button", { name: /个人壁纸.*跟随全站/ }).click();
    await member.getByRole("button", { name: "不使用壁纸", exact: true }).click();
    await expect(chat.locator(".wallpaper-pan-background")).toHaveCount(0);
    const tile = member.locator(`.wallpaper-card:has(img[src="${imagePath}"])`);
    await tile.click();
    await expect(member.getByRole("button", { name: "设为大家壁纸" })).toHaveCount(0);
    await member.getByRole("button", { name: "仅自己使用" }).click();
    await expect(chat).toHaveCSS("background-image", new RegExp(image.fileName));

    await skins.selectOption(CHRISTMAS_THEME);
    await source.selectOption("theme");
    await page.getByLabel("壁纸显示方式").selectOption("cover");
    await page.getByRole("button", { name: "保存外观" }).click();
    await expect(chat).toHaveCSS("background-image", new RegExp(image.fileName));
    await member.getByRole("button", { name: "跟随全站壁纸", exact: true }).click();
    await expect(chat).toHaveCSS("background-image", /winter-christmas-park/);

    const denied = await member.request.put("/api/wallpapers/shared", { headers: memberHeaders, data: {} });
    expect(denied.status()).toBe(403);
  } finally {
    await page.request.post("/api/admin/appearance", { headers, data: {
      defaultTheme: before.defaultTheme, wallpaperSource: before.wallpaperSource ?? null, wallpaperPath: before.wallpaperPath,
      wallpaperFit: before.wallpaperFit, wallpaperPanFocusX: before.wallpaperPanFocusX,
      wallpaperPanDirection: before.wallpaperPanDirection, wallpaperPanSpeed: before.wallpaperPanSpeed
    } });
    await member.request.patch("/api/wallpapers/preference", { headers: memberHeaders, data: { mode: "follow" } });
    if (imageId) await member.request.delete(`/api/wallpapers/${imageId}`, { headers: memberHeaders });
    await page.request.delete(`/api/admin/accounts/${account.id}`, { headers });
    await context.close();
  }
});
