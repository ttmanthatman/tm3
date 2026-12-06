import { expect, test, type APIRequestContext, type Browser, type BrowserContext, type Locator, type Page } from "@playwright/test";
import { E2E_ADMIN, E2E_CHANNELS, E2E_MEMBER } from "../seed-data.js";
import { HANDWRITING_DEFAULT_BRUSH_ALGORITHM, type HandwritingPayload } from "../../src/shared/handwriting.js";
import { focusChat } from "../helpers/chat.js";
import { launchWebKitServer } from "../helpers/webkit.js";

type Account = { username: string; password: string };

async function blockPublicNetwork(page: Page) {
  await page.route("**/*", async (route) => {
    const hostname = new URL(route.request().url()).hostname;
    if (hostname === "127.0.0.1" || hostname === "localhost") {
      await route.continue();
      return;
    }
    await route.abort("blockedbyclient");
  });
}

async function connectionState(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, Record<string, unknown>> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "socket" in candidate);
    return store?.connectionState;
  });
}

async function login(page: Page, account: Account) {
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(account.username);
  await page.getByPlaceholder("密码").fill(account.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  await expect.poll(() => connectionState(page)).toBe("connected");
  await focusChat(page);
}

async function adminToken(request: APIRequestContext) {
  const response = await request.post("/api/auth/login", {
    data: { username: E2E_ADMIN.username, password: E2E_ADMIN.password, deviceName: "handwriting-e2e-setup" }
  });
  expect(response.ok()).toBe(true);
  return ((await response.json()) as { token: string }).token;
}

let memberCreatedByUs = false;

test.beforeAll(async ({ request }) => {
  const token = await adminToken(request);
  const created = await request.post("/api/admin/accounts", {
    headers: { Authorization: `Bearer ${token}` },
    data: { username: E2E_MEMBER.username, password: E2E_MEMBER.password, displayName: E2E_MEMBER.displayName }
  });
  if (created.ok()) {
    memberCreatedByUs = true;
    return;
  }
  expect(created.status()).toBe(409);
});

test.afterAll(async ({ request }) => {
  if (!memberCreatedByUs) return;
  const token = await adminToken(request);
  const headers = { Authorization: `Bearer ${token}` };
  const response = await request.get("/api/admin/accounts", { headers });
  const body = (await response.json()) as { accounts: Array<{ id: number; username: string }> };
  const member = body.accounts.find((account) => account.username === E2E_MEMBER.username);
  if (member) await request.delete(`/api/admin/accounts/${member.id}`, { headers });
});

async function openHandwritingComposer(page: Page) {
  await focusChat(page);
  await page.getByRole("button", { name: "更多功能", exact: true }).click();
  await page.getByRole("button", { name: "手写", exact: true }).click();
  const dialog = page.getByRole("dialog", { name: "逐字手写" });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function drawStroke(page: Page, canvas: Locator, points: Array<[number, number]>) {
  const box = await canvas.boundingBox();
  if (!box) throw new Error("手写画板不可见");
  const [first, ...rest] = points;
  await page.mouse.move(box.x + box.width * first[0], box.y + box.height * first[1]);
  await page.mouse.down();
  for (const [x, y] of rest) {
    await page.mouse.move(box.x + box.width * x, box.y + box.height * y, { steps: 3 });
  }
  await page.mouse.up();
}

async function drawTouchStroke(canvas: Locator, points: Array<[number, number]>) {
  const box = await canvas.boundingBox();
  if (!box) throw new Error("手写画板不可见");
  const eventPoint = (point: [number, number]) => ({
    clientX: box.x + box.width * point[0],
    clientY: box.y + box.height * point[1]
  });
  const [first, ...rest] = points;
  await canvas.dispatchEvent("pointerdown", {
    pointerId: 17,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    ...eventPoint(first)
  });
  for (const point of rest) {
    await canvas.dispatchEvent("pointermove", {
      pointerId: 17,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      ...eventPoint(point)
    });
  }
  await canvas.dispatchEvent("pointerup", {
    pointerId: 17,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    ...eventPoint(points.at(-1)!)
  });
}

async function setNativeColor(dialog: Locator, label: string, color: string) {
  const input = dialog.locator(`input[aria-label="${label}"]`);
  await input.evaluate((element, value) => {
    const field = element as HTMLInputElement;
    field.value = value;
    field.dispatchEvent(new Event("input", { bubbles: true }));
    field.dispatchEvent(new Event("change", { bubbles: true }));
  }, color);
}

async function longPressColorButton(dialog: Locator, label: string) {
  const button = dialog.getByRole("button", { name: label, exact: true });
  await button.dispatchEvent("pointerdown", { pointerId: 1, pointerType: "mouse", button: 0 });
  await dialog.page().waitForTimeout(500);
  await button.dispatchEvent("pointerup", { pointerId: 1, pointerType: "mouse", button: 0 });
}

async function composeTwoCharacters(page: Page, dialog: Locator) {
  const canvas = dialog.getByLabel("当前手写字格");
  await dialog.getByRole("button", { name: "选择朱红", exact: true }).click();
  await drawStroke(page, canvas, [[0.2, 0.25], [0.5, 0.2], [0.8, 0.3]]);
  await drawStroke(page, canvas, [[0.5, 0.2], [0.5, 0.75]]);
  await expect(dialog.locator(".handwriting-tip-mirror-frame")).toBeHidden();
  await dialog.screenshot({ path: "output/playwright/handwriting-brush-ink.png" });
  await dialog.getByRole("button", { name: "完成此字", exact: true }).click();
  await expect(dialog.getByText("1 / 30", { exact: true }).first()).toBeVisible();

  await dialog.getByRole("button", { name: "硬笔", exact: true }).click();
  await dialog.getByRole("button", { name: "选择蓝色", exact: true }).click();
  await drawStroke(page, canvas, [[0.22, 0.3], [0.78, 0.3]]);
  await drawStroke(page, canvas, [[0.3, 0.2], [0.7, 0.78]]);
  await expect(dialog.getByText(/发送时会包含尚未点“完成此字”的最后一字。/)).toBeVisible();
}

async function expectComposerInsideViewport(page: Page, dialog: Locator) {
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect.poll(async () => {
      const box = await dialog.boundingBox();
      return box ? box.x >= 0 && box.x + box.width <= width && box.y >= 0 && box.y + box.height <= 844 : false;
    }).toBe(true);
    const panel = await dialog.locator(".handwriting-composer-modal").boundingBox();
    expect(panel!.width).toBe(width);
    // WebKit rounds viewport CSS units to fractional pixels.
    expect(Math.abs(panel!.height - 844)).toBeLessThan(1);
    const pad = await dialog.getByLabel("当前手写字格").boundingBox();
    expect(pad!.width).toBeGreaterThanOrEqual(width < 600 ? width - 12 : 500);
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

async function expectPaperAndGlowShareRow(page: Page, dialog: Locator) {
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const paperLabel = dialog.locator(".handwriting-paper-toggle");
    const glowLabel = dialog.locator(".handwriting-glow-toggle");
    await expect(paperLabel).toBeVisible();
    await expect(glowLabel).toBeVisible();
    const [paperBox, glowBox] = await Promise.all([paperLabel.boundingBox(), glowLabel.boundingBox()]);
    expect(paperBox).not.toBeNull();
    expect(glowBox).not.toBeNull();
    expect(Math.abs((paperBox!.y + paperBox!.height / 2) - (glowBox!.y + glowBox!.height / 2))).toBeLessThanOrEqual(2);
    expect(paperBox!.x).toBeLessThan(glowBox!.x);
    expect(paperBox!.x + paperBox!.width).toBeLessThanOrEqual(glowBox!.x);
    const toolsBox = await dialog.locator(".handwriting-tools").boundingBox();
    for (const button of await dialog.getByRole("group", { name: "笔画颜色" }).getByRole("button").all()) {
      const box = await button.boundingBox();
      expect(box!.x).toBeGreaterThanOrEqual(toolsBox!.x);
      expect(box!.x + box!.width).toBeLessThanOrEqual(toolsBox!.x + toolsBox!.width);
    }
    await dialog.screenshot({ path: `output/playwright/handwriting-composer-${width}-dialog.png` });
  }
  await page.setViewportSize({ width: 390, height: 844 });
}

async function latestHandwriting(page: Page) {
  return page.evaluate(() => {
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, Record<string, unknown>> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "messages" in candidate);
    const messages = (store?.messages || []) as Array<{ id: number; type: string; content: string; payload: unknown; clientRequestId?: string }>;
    const message = messages.filter((entry) => entry.type === "handwriting").at(-1);
    return message ? JSON.parse(JSON.stringify(message)) as typeof message : null;
  });
}

async function startCanvasSampling(page: Page, key: string, durationMs = 900) {
  await page.evaluate(({ sampleKey, duration }) => {
    const state = window as typeof window & { __handwritingSamples?: Record<string, string[]> };
    state.__handwritingSamples ||= {};
    state.__handwritingSamples[sampleKey] = [];
    const sample = () => {
      const root = [...document.querySelectorAll<HTMLElement>(".handwriting-message")].at(-1);
      const canvases = [...(root?.querySelectorAll<HTMLCanvasElement>("canvas") || [])];
      if (!canvases.length) return;
      let hasInk = false;
      for (const canvas of canvases) {
        const pixels = canvas.getContext("2d")?.getImageData(0, 0, canvas.width, canvas.height).data;
        if (pixels && pixels.some((value, index) => index % 4 === 3 && value > 0)) {
          hasInk = true;
          break;
        }
      }
      if (hasInk) state.__handwritingSamples![sampleKey].push(canvases.map((canvas) => canvas.toDataURL()).join("|"));
    };
    const timer = window.setInterval(sample, 16);
    window.setTimeout(() => window.clearInterval(timer), duration);
  }, { sampleKey: key, duration: durationMs });
}

async function distinctSampleCount(page: Page, key: string) {
  return page.evaluate((sampleKey) => {
    const samples = (window as typeof window & { __handwritingSamples?: Record<string, string[]> }).__handwritingSamples?.[sampleKey] || [];
    return new Set(samples).size;
  }, key);
}

async function canvasSignature(message: Locator) {
  return message.evaluate((element) => [...element.querySelectorAll<HTMLCanvasElement>("canvas")].map((canvas) => canvas.toDataURL()).join("|"));
}

async function newLoggedInPage(browser: Browser, account: Account) {
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  await blockPublicNetwork(page);
  await login(page, account);
  return { context, page };
}

test("手机毛笔微晃后加速不会留下大头且重绘轮廓一致", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await login(page, E2E_MEMBER);
  const dialog = await openHandwritingComposer(page);
  await dialog.getByRole("button", { name: "毛笔", exact: true }).click();
  await dialog.locator("summary").filter({ hasText: "毛笔参数" }).click();
  for (const [label, value] of [["毛笔粗细", "84"], ["毛笔速度响应", "50"], ["毛笔笔头滞后", "100"]]) {
    await dialog.getByLabel(label, { exact: true }).evaluate((element, next) => {
      (element as HTMLInputElement).value = next;
      element.dispatchEvent(new Event("input", { bubbles: true }));
      element.dispatchEvent(new Event("change", { bubbles: true }));
    }, value);
  }
  await dialog.getByRole("button", { name: "选择紫色", exact: true }).click();
  const glow = dialog.getByRole("checkbox", { name: "光晕", exact: true });
  if (await glow.isChecked()) await glow.uncheck();
  const canvas = dialog.getByLabel("当前手写字格");
  const profile = () => canvas.evaluate((element) => {
    const canvas = element as HTMLCanvasElement;
    const pixels = canvas.getContext("2d")!.getImageData(0, 0, canvas.width, canvas.height).data;
    const heightIn = (left: number, right: number) => {
      let largest = 0;
      for (let x = Math.floor(canvas.width * left); x < canvas.width * right; x++) {
        let count = 0;
        for (let y = 0; y < canvas.height; y++) if (pixels[(y * canvas.width + x) * 4 + 3] > 80) count++;
        largest = Math.max(largest, count);
      }
      return largest;
    };
    return { head: heightIn(0.18, 0.215), body: heightIn(0.35, 0.65) };
  });
  for (const algorithm of ["follow", "slanted"]) {
    const clear = dialog.getByRole("button", { name: "清空当前字", exact: true });
    if (await clear.isEnabled()) await clear.click();
    await dialog.getByLabel("毛笔算法", { exact: true }).selectOption(algorithm);
    await canvas.scrollIntoViewIfNeeded();
    await canvas.evaluate(async (element) => {
      const startTime = performance.now();
      const dispatch = async (type: string, x: number, y: number, time: number) => {
        // Viewport changes can still adjust modal scrolling. Synthetic input
        // describes points within the pad, so map against its current rect.
        const box = element.getBoundingClientRect();
        const event = new PointerEvent(type, {
          bubbles: true, pointerId: 41, pointerType: "touch", isPrimary: true,
          button: 0, buttons: type === "pointerup" ? 0 : 1,
          clientX: box.x + (box.width * x) / 10000,
          clientY: box.y + (box.height * y) / 10000
        });
        Object.defineProperty(event, "timeStamp", { value: startTime + time });
        element.dispatchEvent(event);
        await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
      };
      await dispatch("pointerdown", 2000, 3000, 0);
      for (let index = 1; index <= 16; index++) await dispatch("pointermove", 2000 + (index % 2 ? 30 : -30), 3000 + (index % 3 ? 20 : -20), index * 20);
      for (let index = 1; index <= 40; index++) await dispatch("pointermove", 2000 + index * 150, 3000, 320 + index * 8);
      await dispatch("pointerup", 8000, 3000, 650);
    });
    const live = await profile();
    await canvas.screenshot({ path: `output/playwright/handwriting-natural-${algorithm}-390.png` });
    expect(live.head).toBeGreaterThan(0);
    expect(live.body).toBeGreaterThan(live.head);
    await page.setViewportSize({ width: 1280, height: 844 });
    await page.setViewportSize({ width: 390, height: 844 });
    await expect.poll(profile).toEqual(live);
  }
});

test("桌面鼠标和手写笔显示笔尖镜并在结束或取消后隐藏", async ({ page }) => {
  await blockPublicNetwork(page);
  await page.setViewportSize({ width: 1280, height: 844 });
  await login(page, E2E_MEMBER);
  const dialog = await openHandwritingComposer(page);
  await dialog.getByRole("button", { name: "毛笔", exact: true }).click();
  const canvas = dialog.getByLabel("当前手写字格");
  const mirror = dialog.locator(".handwriting-tip-mirror-frame");
  await expect(dialog.getByRole("checkbox", { name: "笔尖观察窗", exact: true })).not.toBeChecked();
  await dialog.getByRole("checkbox", { name: "笔尖观察窗", exact: true }).check();
  await canvas.scrollIntoViewIfNeeded();
  const box = (await canvas.boundingBox())!;
  await expect(mirror).toBeHidden();
  await page.mouse.move(box.x + box.width * 0.3, box.y + box.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.4, { steps: 8 });
  await expect(mirror).toBeVisible();
  await dialog.screenshot({ path: "output/playwright/handwriting-tip-mirror-mouse-desktop.png" });
  await page.mouse.up();
  await expect(mirror).toBeHidden();
  for (const endEvent of ["pointerup", "pointercancel", "lostpointercapture"]) {
    const pointer = { pointerId: 19, pointerType: "pen", isPrimary: true, button: 0, clientX: box.x + box.width * 0.4, clientY: box.y + box.height * 0.5 };
    await canvas.dispatchEvent("pointerdown", pointer);
    await expect(mirror).toBeVisible();
    await canvas.dispatchEvent(endEvent, pointer);
    await expect(mirror).toBeHidden();
  }
});

test("可选笔尖观察窗始终在写字区外并在抬笔后隐藏", async ({ page }) => {
  await page.setViewportSize({ width: 360, height: 844 });
  await login(page, E2E_MEMBER);
  const dialog = await openHandwritingComposer(page);
  await dialog.getByRole("button", { name: "毛笔", exact: true }).click();
  const canvas = dialog.getByLabel("当前手写字格");
  const mirror = dialog.locator(".handwriting-tip-mirror-frame");
  await drawTouchStroke(canvas, [[0.25, 0.35], [0.5, 0.5], [0.76, 0.32]]);
  await expect(mirror).toBeHidden();
  await dialog.getByRole("button", { name: "清空当前字", exact: true }).click();
  await expect(dialog.getByRole("button", { name: "清空当前字", exact: true })).toBeDisabled();

  await dialog.getByRole("checkbox", { name: "笔尖观察窗", exact: true }).check();
  await canvas.scrollIntoViewIfNeeded();
  const box = await canvas.boundingBox();
  if (!box) throw new Error("手写画板不可见");
  await canvas.dispatchEvent("pointerdown", {
    pointerId: 18,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX: box.x + box.width * 0.3,
    clientY: box.y + box.height * 0.3
  });
  await expect(mirror).toBeVisible();
  const mobileMirror = await mirror.boundingBox();
  expect(mobileMirror!.width).toBe(140);
  expect(mobileMirror!.height).toBe(124);
  expect(mobileMirror!.y + mobileMirror!.height).toBeLessThanOrEqual(box.y);
  expect(mobileMirror!.x).toBeLessThanOrEqual(box.x + 20);
  await dialog.screenshot({ path: "output/playwright/handwriting-tip-mirror-touch-mobile.png" });

  await page.setViewportSize({ width: 390, height: 844 });
  const mobile390 = (await mirror.boundingBox())!;
  const pad390 = (await canvas.boundingBox())!;
  expect(mobile390.y + mobile390.height).toBeLessThanOrEqual(pad390.y);
  expect(mobile390.x).toBeGreaterThanOrEqual(0);
  expect(mobile390.x + mobile390.width).toBeLessThanOrEqual(390);

  await page.setViewportSize({ width: 1280, height: 844 });
  await expect.poll(async () => (await mirror.boundingBox())?.width).toBe(160);
  const desktopMirror = await mirror.boundingBox();
  const desktopCanvas = await canvas.boundingBox();
  expect(desktopMirror!.height).toBe(140);
  expect(desktopMirror!.y + desktopMirror!.height).toBeLessThanOrEqual(desktopCanvas!.y);
  await dialog.screenshot({ path: "output/playwright/handwriting-tip-mirror-touch-desktop.png" });
  await canvas.dispatchEvent("pointerup", {
    pointerId: 18,
    pointerType: "touch",
    isPrimary: true,
    button: 0,
    clientX: desktopCanvas!.x + desktopCanvas!.width * 0.3,
    clientY: desktopCanvas!.y + desktopCanvas!.height * 0.3
  });
  await expect(mirror).toBeHidden();
});

test("毛笔算法和颜色保存后保持选择并在刷新后恢复", async ({ page }) => {
  test.setTimeout(60_000);
  await blockPublicNetwork(page);
  await login(page, E2E_MEMBER);
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    const dialog = await openHandwritingComposer(page);
    await dialog.getByRole("button", { name: "毛笔", exact: true }).click();
    await dialog.getByText("毛笔参数", { exact: true }).click();
    const algorithm = dialog.getByLabel("毛笔算法");
    for (const value of ["slanted", "follow"] as const) {
      const saved = page.waitForResponse((response) => response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH" && response.request().postDataJSON()?.handwritingPreferences?.brush?.algorithm === value && response.ok());
      await algorithm.selectOption(value);
      await saved;
      await expect(algorithm).toHaveValue(value);
    }
    const resetSaved = page.waitForResponse((response) => response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH" && response.request().postDataJSON()?.handwritingPreferences?.brush?.algorithm === HANDWRITING_DEFAULT_BRUSH_ALGORITHM && response.ok());
    await dialog.getByRole("button", { name: "恢复默认参数", exact: true }).click();
    await resetSaved;
    await expect(algorithm).toHaveValue(HANDWRITING_DEFAULT_BRUSH_ALGORITHM);
    const followSaved = page.waitForResponse((response) => response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH" && response.request().postDataJSON()?.handwritingPreferences?.brush?.algorithm === "follow" && response.ok());
    await algorithm.selectOption("follow");
    await followSaved;
    await expect(algorithm).toHaveValue("follow");
    const colorSaved = page.waitForResponse((response) => response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH" && response.request().postDataJSON()?.handwritingPreferences?.selectedIndex === 5 && response.ok());
    await dialog.getByRole("button", { name: "选择紫色", exact: true }).click();
    await colorSaved;
    await expect(algorithm).toHaveValue("follow");
    await expect(dialog.getByRole("button", { name: "选择紫色", exact: true })).toHaveAttribute("aria-pressed", "true");
    await expect(dialog.locator(".handwriting-status")).not.toContainText("保存失败");
    await page.reload();
    await expect.poll(() => connectionState(page)).toBe("connected");
    const restored = await openHandwritingComposer(page);
    await restored.getByText("毛笔参数", { exact: true }).click();
    await expect(restored.getByLabel("毛笔算法")).toHaveValue("follow");
    await expect(restored.getByRole("button", { name: "选择紫色", exact: true })).toHaveAttribute("aria-pressed", "true");
    await restored.getByRole("button", { name: "关闭", exact: true }).click();
  }
});

test("真迹壹在 Chromium 与 WebKit 保存参数、鼠标触摸书写并发送持久化", async ({ baseURL, page }) => {
  test.setTimeout(90000);
  const { browser: safari, close } = await launchWebKitServer();
  let safariContext: BrowserContext | undefined;
  try {
    safariContext = await safari.newContext({ baseURL });
    const safariPage = await safariContext.newPage();
    for (const [name, target] of [["chromium", page], ["webkit", safariPage]] as const) {
      const threshold = name === "chromium" ? "240" : "260";
      const scale = name === "chromium" ? "0.07" : "0.08";
      await blockPublicNetwork(target);
      await target.setViewportSize({ width: 390, height: 844 });
      await login(target, E2E_MEMBER);
      const dialog = await openHandwritingComposer(target);
      await dialog.getByRole("button", { name: "毛笔", exact: true }).click();
      await dialog.getByText("毛笔参数", { exact: true }).click();
      const algorithmSaved = target.waitForResponse((response) => response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH" && response.request().postDataJSON()?.handwritingPreferences?.brush?.algorithm === "true-v1" && response.ok());
      await dialog.getByLabel("毛笔算法").selectOption("true-v1");
      await algorithmSaved;
      for (const [label, key, value] of [["毛笔停顿阈值（毫秒）", "pauseThresholdMs", threshold], ["毛笔停顿后转向倍率", "pausedRotationScale", scale]] as const) {
        const saved = target.waitForResponse((response) => response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH" && response.request().postDataJSON()?.handwritingPreferences?.brush?.[key] === Number(value) && response.ok());
        await dialog.getByLabel(label, { exact: true }).fill(value);
        await dialog.getByLabel(label, { exact: true }).press("Tab");
        await saved;
      }
      for (const width of [360, 390, 1280]) {
        await target.setViewportSize({ width, height: 844 });
        for (const label of ["毛笔算法", "毛笔停顿阈值（毫秒）", "毛笔停顿后转向倍率"]) {
          const field = dialog.getByLabel(label, { exact: true });
          await expect(field).toBeVisible();
          const box = await field.boundingBox();
          expect(box!.x).toBeGreaterThanOrEqual(0);
          expect(box!.x + box!.width).toBeLessThanOrEqual(width + 1);
        }
      }
      await target.setViewportSize({ width: 390, height: 844 });
      await target.reload();
      await expect.poll(() => connectionState(target)).toBe("connected");
      const restored = await openHandwritingComposer(target);
      await restored.getByText("毛笔参数", { exact: true }).click();
      await expect(restored.getByLabel("毛笔算法")).toHaveValue("true-v1");
      await expect(restored.getByLabel("毛笔停顿阈值（毫秒）", { exact: true })).toHaveValue(threshold);
      await expect(restored.getByLabel("毛笔停顿后转向倍率", { exact: true })).toHaveValue(scale);
      const clear = restored.getByRole("button", { name: "清空当前字", exact: true });
      if (await clear.isEnabled()) await clear.click();
      const canvas = restored.getByLabel("当前手写字格");
      await restored.getByText("毛笔参数", { exact: true }).click();
      await drawStroke(target, canvas, [[0.2, 0.3], [0.65, 0.3], [0.3, 0.5]]);
      await canvas.evaluate(async (element) => {
        const start = performance.now();
        const dispatch = async (type: string, x: number, y: number, time: number) => {
          const box = element.getBoundingClientRect();
          const event = new PointerEvent(type, { bubbles: true, pointerId: 41, pointerType: "touch", isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, clientX: box.x + box.width * x / 10000, clientY: box.y + box.height * y / 10000 });
          Object.defineProperty(event, "timeStamp", { value: start + time });
          element.dispatchEvent(event);
          await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()));
        };
        await dispatch("pointerdown", 1500, 5000, 0);
        for (let i = 1; i <= 30; i++) await dispatch("pointermove", 1500 + i * 120, 5000, i * 8);
        await dispatch("pointermove", 5100, 5000, 540);
        for (let i = 1; i <= 18; i++) await dispatch("pointermove", Math.round(5100 - i * 80 * Math.cos(Math.PI / 6)), 5000 + i * 40, 540 + i * 16);
        await dispatch("pointerup", Math.round(5100 - 18 * 80 * Math.cos(Math.PI / 6)), 5720, 840);
      });
      await canvas.screenshot({ path: `output/playwright/handwriting-true-v1-${name}-390.png` });
      await restored.getByRole("button", { name: "发送", exact: true }).click();
      await expect(restored).toBeHidden();
      const expected = { characters: [{ strokes: [
        { brush: { algorithm: "true-v1", pauseThresholdMs: Number(threshold), pausedRotationScale: Number(scale) } },
        { brush: { algorithm: "true-v1", pauseThresholdMs: Number(threshold), pausedRotationScale: Number(scale) } }
      ] }] };
      await expect.poll(async () => (await latestHandwriting(target))?.payload).toMatchObject(expected);
      const sent = await latestHandwriting(target);
      await target.reload();
      await expect.poll(() => connectionState(target)).toBe("connected");
      await expect.poll(async () => (await latestHandwriting(target))?.id).toBe(sent!.id);
      expect((await latestHandwriting(target))!.payload).toMatchObject(expected);
    }
  } finally {
    await close(safariContext);
  }
});

test("两账号真实收发、刷新静态、手动重播、重连与撤回", async ({ browser }) => {
  test.setTimeout(90_000);
  const senderSession = await newLoggedInPage(browser, E2E_ADMIN);
  const receiverSession = await newLoggedInPage(browser, E2E_MEMBER);
  const sender = senderSession.page;
  const receiver = receiverSession.page;

  try {
    const dialog = await openHandwritingComposer(sender);
    await dialog.getByRole("button", { name: "毛笔", exact: true }).click();
    await dialog.getByText("毛笔参数", { exact: true }).click();
    await dialog.getByRole("slider", { name: "毛笔粗细" }).fill("55");
    await dialog.getByRole("slider", { name: "毛笔速度响应" }).fill("75");
    await dialog.getByRole("slider", { name: "毛笔笔头滞后" }).fill("40");
    await dialog.getByLabel("毛笔算法").selectOption("slanted");
    await dialog.getByText("毛笔参数", { exact: true }).click();
    await expect(dialog.getByText("已完成的字", { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("group", { name: "笔画颜色", exact: true })).toBeVisible();
    await expect(dialog.getByText("当前字格", { exact: true })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "清空当前字", exact: true })).toBeDisabled();
    await expect(dialog.getByText("小秘密：长按调出调色盘", { exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "自定义颜色", exact: true })).toBeVisible();
    await dialog.getByRole("button", { name: "自定义颜色", exact: true }).click();
    const customPicker = dialog.getByRole("dialog", { name: "调色盘" });
    await expect(customPicker).toBeVisible();
    await expect(customPicker.locator('input[type="color"]')).toBeVisible();
    await setNativeColor(customPicker, "调色盘颜色", "#123456");
    await expect(customPicker).toBeVisible();
    await expect(customPicker.locator('input[aria-label="调色盘颜色"]')).toHaveValue("#123456");
    await customPicker.getByRole("button", { name: "关闭调色盘", exact: true }).click();
    await longPressColorButton(dialog, "选择朱红");
    const slotPicker = dialog.getByRole("dialog", { name: "调色盘" });
    await expect(slotPicker).toBeVisible();
    await expect(slotPicker.locator('input[type="color"]')).toBeVisible();
    await setNativeColor(slotPicker, "调色盘颜色", "#ff2d55");
    await expect(slotPicker).toBeVisible();
    await expect(slotPicker.locator('input[aria-label="调色盘颜色"]')).toHaveValue("#ff2d55");
    await slotPicker.getByRole("button", { name: "关闭调色盘", exact: true }).click();
    await dialog.getByRole("checkbox", { name: "显示纸张" }).check();
    await setNativeColor(dialog, "纸张颜色", "#fff1d6");
    await dialog.getByRole("checkbox", { name: "光晕" }).check();
    await expectPaperAndGlowShareRow(sender, dialog);
    await setNativeColor(dialog, "光晕颜色", "#aabbcc");
    await dialog.getByRole("slider", { name: "光晕密度" }).fill("72");
    await dialog.getByRole("slider", { name: "光晕宽度" }).fill("48");
    const memberDialog = await openHandwritingComposer(receiver);
    await memberDialog.getByRole("button", { name: "毛笔", exact: true }).click();
    await memberDialog.getByText("毛笔参数", { exact: true }).click();
    await expect(memberDialog.getByRole("slider", { name: "毛笔粗细" })).toBeVisible();
    await expect(memberDialog.getByRole("slider", { name: "毛笔速度响应" })).toBeVisible();
    await expect(memberDialog.getByRole("slider", { name: "毛笔笔头滞后" })).toBeVisible();
    await memberDialog.getByRole("slider", { name: "毛笔速度响应" }).fill("20");
    await memberDialog.getByRole("slider", { name: "毛笔笔头滞后" }).fill("15");
    const memberSaved = receiver.waitForResponse((response) => response.url().endsWith("/api/me/preferences") && response.request().method() === "PATCH" && response.request().postDataJSON()?.handwritingPreferences?.brush?.algorithm === "slanted" && response.ok());
    await memberDialog.getByLabel("毛笔算法").selectOption("slanted");
    await memberSaved;
    await receiver.reload();
    await expect.poll(() => connectionState(receiver)).toBe("connected");
    const restoredMember = await openHandwritingComposer(receiver);
    await restoredMember.getByText("毛笔参数", { exact: true }).click();
    await expect(restoredMember.getByRole("slider", { name: "毛笔速度响应" })).toHaveValue("20");
    await expect(restoredMember.getByRole("slider", { name: "毛笔笔头滞后" })).toHaveValue("15");
    await expect(restoredMember.getByLabel("毛笔算法")).toHaveValue("slanted");
    await expect(dialog.getByRole("button", { name: "毛笔", exact: true })).toHaveAttribute("aria-pressed", "true");
    await restoredMember.getByRole("checkbox", { name: "光晕" }).check();
    await expect(restoredMember.getByRole("slider", { name: "光晕密度" })).toHaveCount(0);
    await restoredMember.getByRole("button", { name: "关闭", exact: true }).click();
    await expectComposerInsideViewport(sender, dialog);
    await composeTwoCharacters(sender, dialog);
    await dialog.getByRole("button", { name: "预览播放", exact: true }).click();
    await expect(dialog.getByRole("button", { name: "停止预览", exact: true })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "预览播放", exact: true })).toBeVisible();

    await startCanvasSampling(receiver, "realtime");
    await dialog.getByRole("button", { name: "发送", exact: true }).click();
    await expect(dialog).toBeHidden();

    const receiverMessage = receiver.getByRole("button", { name: "手写消息，共 2 字，点击重新播放", exact: true }).last();
    await expect(receiverMessage).toBeVisible();
    expect(await receiverMessage.evaluate((element) => getComputedStyle(element).backgroundColor)).toBe("rgb(255, 241, 214)");
    await receiver.waitForTimeout(950);
    expect(await distinctSampleCount(receiver, "realtime")).toBeGreaterThan(1);

    const [senderDto, receiverDto] = await Promise.all([latestHandwriting(sender), latestHandwriting(receiver)]);
    expect(senderDto).not.toBeNull();
    expect(receiverDto).toMatchObject({
      id: senderDto!.id,
      content: "[手写消息]",
      type: "handwriting",
      payload: senderDto!.payload
    });
    expect((receiverDto!.payload as { characters: unknown[] }).characters).toHaveLength(2);
    expect(receiverDto!.payload).toMatchObject({
      paper: { color: "#fff1d6" },
      glow: { color: "#aabbcc", density: 72, width: 48 },
      characters: [
        { strokes: [{ color: "#ff2d55", brush: { size: 55, sensitivity: 75, lag: 40, algorithm: "slanted", version: 2 } }, { color: "#ff2d55", brush: { size: 55, sensitivity: 75, lag: 40, algorithm: "slanted", version: 2 } }] },
        { strokes: [{ color: "#268cff" }, { color: "#268cff" }] }
      ]
    });

    await receiver.reload();
    await expect.poll(() => connectionState(receiver)).toBe("connected");
    const historyMessage = receiver.getByRole("button", { name: "手写消息，共 2 字，点击重新播放", exact: true }).last();
    await expect(historyMessage).toBeVisible();
    await expect(historyMessage.locator("canvas")).toHaveCount(2);
    // Render the same payload to completion offscreen before sampling the frame-budgeted message.
    const staticSignature = await historyMessage.evaluate(async (element, payload) => {
      const rendererPath = "/src/client/features/handwriting/handwritingRenderer.ts";
      const { drawHandwritingCharacterSteps } = await import(rendererPath) as typeof import("../../src/client/features/handwriting/handwritingRenderer");
      const canvases = element.querySelectorAll("canvas");
      return payload.characters.map((character, index) => {
        const reference = document.createElement("canvas");
        const bounds = canvases[index].getBoundingClientRect();
        reference.getBoundingClientRect = () => bounds;
        const drawing = drawHandwritingCharacterSteps(reference, character, { glow: payload.glow });
        while (!drawing.next().done) { /* Flush each queued drawing step into the reference canvas. */ }
        return reference.toDataURL();
      }).join("|");
    }, receiverDto!.payload as HandwritingPayload);
    expect(staticSignature).toContain("data:image/png;base64,");
    await expect.poll(() => canvasSignature(historyMessage)).toBe(staticSignature);

    await startCanvasSampling(receiver, "manual-replay", 2_000);
    await historyMessage.click();
    await expect.poll(() => distinctSampleCount(receiver, "manual-replay")).toBeGreaterThan(1);
    await expect.poll(() => canvasSignature(historyMessage)).toBe(staticSignature);

    await receiver.evaluate(() => {
      const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
      const provides = root?.__vue_app__?._context?.provides;
      const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
        | { _s?: Map<string, Record<string, unknown>> }
        | undefined;
      const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "socket" in candidate);
      const socket = store?.socket as { disconnect(): void; connect(): void } | undefined;
      if (!socket) throw new Error("chat socket was not found");
      socket.disconnect();
      socket.connect();
    });
    await expect.poll(() => connectionState(receiver)).toBe("connected");

    const recall = await sender.evaluate(async (messageId) => {
      const token = localStorage.getItem("team-chat-token");
      const response = await fetch(`/api/messages/${messageId}/recall`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: "{}"
      });
      return { ok: response.ok, status: response.status, body: await response.json() };
    }, senderDto!.id);
    expect(recall).toMatchObject({ ok: true, status: 200, body: { success: true } });
    await expect(receiver.locator(`[data-message-id="${senderDto!.id}"]`)).toContainText("撤回了一条消息");
    await expect(receiverMessage).toHaveCount(0);

    await sender.reload();
    await expect.poll(() => connectionState(sender)).toBe("connected");
    const savedDialog = await openHandwritingComposer(sender);
    await savedDialog.getByRole("button", { name: "自定义颜色", exact: true }).click();
    const savedPicker = savedDialog.getByRole("dialog", { name: "调色盘" });
    await expect(savedPicker.locator('input[aria-label="调色盘颜色"]')).toHaveValue("#123456");
    await savedPicker.getByRole("button", { name: "关闭调色盘", exact: true }).click();
    await expect(savedDialog.getByRole("button", { name: "硬笔", exact: true })).toHaveAttribute("aria-pressed", "true");
    await savedDialog.getByRole("button", { name: "毛笔", exact: true }).click();
    await savedDialog.getByText("毛笔参数", { exact: true }).click();
    await expect(savedDialog.getByRole("slider", { name: "毛笔粗细" })).toHaveValue("55");
    await expect(savedDialog.getByRole("slider", { name: "毛笔速度响应" })).toHaveValue("75");
    await expect(savedDialog.getByRole("slider", { name: "毛笔笔头滞后" })).toHaveValue("40");
    await expect(savedDialog.getByLabel("毛笔算法")).toHaveValue("slanted");
    await expect(savedDialog.getByRole("checkbox", { name: "显示纸张" })).toBeChecked();
    await expect(savedDialog.locator('input[aria-label="纸张颜色"]')).toHaveValue("#fff1d6");
    await expect(savedDialog.getByRole("checkbox", { name: "光晕" })).toBeChecked();
    await expect(savedDialog.locator('input[aria-label="光晕颜色"]')).toHaveValue("#aabbcc");
    await expect(savedDialog.getByRole("slider", { name: "光晕密度" })).toHaveValue("72");
    await expect(savedDialog.getByRole("slider", { name: "光晕宽度" })).toHaveValue("48");
    await expect(savedDialog.getByRole("button", { name: "选择蓝色", exact: true })).toHaveAttribute("aria-pressed", "true");
  } finally {
    await Promise.all([senderSession.context.close(), receiverSession.context.close()]);
  }
});

test("服务端已落库但 ACK 丢失时沿用原 UUID 重试且只保留一条", async ({ page }) => {
  test.setTimeout(60_000);
  await blockPublicNetwork(page);
  await login(page, E2E_ADMIN);
  await page.evaluate(() => {
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, Record<string, unknown>> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "socket" in candidate);
    const socket = store?.socket as {
      listeners(event: string): Array<(...args: unknown[]) => void>;
      off(event: string, listener: (...args: unknown[]) => void): void;
      emit(...args: unknown[]): unknown;
    } | undefined;
    if (!socket) throw new Error("chat socket was not found");
    for (const listener of socket.listeners("message:new")) socket.off("message:new", listener);
    const originalEmit = socket.emit.bind(socket);
    let intercept = true;
    socket.emit = (...args: unknown[]) => {
      if (args[0] !== "message:send" || !intercept) return originalEmit(...args);
      intercept = false;
      const data = args[1] as { clientRequestId?: string };
      (window as typeof window & { __droppedHandwritingRequestId?: string }).__droppedHandwritingRequestId = data.clientRequestId;
      const ack = args[2] as ((error: Error | null, response?: unknown) => void) | undefined;
      return originalEmit(args[0], args[1], (_error: Error | null, _response?: unknown) => {
        queueMicrotask(() => ack?.(new Error("simulated lost ACK after commit")));
      });
    };
  });

  const dialog = await openHandwritingComposer(page);
  const canvas = dialog.getByLabel("当前手写字格");
  await drawStroke(page, canvas, [[0.2, 0.2], [0.5, 0.5], [0.8, 0.25]]);
  await dialog.getByRole("button", { name: "发送", exact: true }).click();
  await expect(dialog).toBeHidden();
  const pending = page.locator(".composer-unconfirmed-row").filter({ hasText: "未确认 · [手写消息]" });
  await expect(pending).toBeVisible();
  const requestId = await page.evaluate(() => (window as typeof window & { __droppedHandwritingRequestId?: string }).__droppedHandwritingRequestId);
  expect(requestId).toMatch(/^[0-9a-f-]{36}$/);

  await pending.getByRole("button", { name: "重试", exact: true }).click();
  await expect(pending).toHaveCount(0);
  await page.reload();
  await expect.poll(() => connectionState(page)).toBe("connected");
  const persisted = await page.evaluate((clientRequestId) => {
    const root = document.querySelector("#app") as HTMLElement & { __vue_app__?: { _context?: { provides?: Record<PropertyKey, unknown> } } };
    const provides = root?.__vue_app__?._context?.provides;
    const pinia = Reflect.ownKeys(provides || {}).map((key) => provides?.[key]).find((value) => value && typeof value === "object" && "_s" in value) as
      | { _s?: Map<string, Record<string, unknown>> }
      | undefined;
    const store = [...(pinia?._s?.values() || [])].find((candidate) => "connectionState" in candidate && "messages" in candidate);
    const matches = ((store?.messages || []) as Array<{ id: number; clientRequestId?: string }>).filter((message) => message.clientRequestId === clientRequestId);
    return { count: matches.length, messageId: matches[0]?.id };
  }, requestId);
  expect(persisted.count).toBe(1);
  const persistedRow = page.locator(`[data-message-id="${persisted.messageId}"]`);
  await expect(persistedRow.getByRole("button", { name: "手写消息，共 1 字，点击重新播放", exact: true })).toHaveCount(1);
});
