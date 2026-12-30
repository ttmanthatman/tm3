import { expect, test, type BrowserContext } from "@playwright/test";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";
import { launchWebKitServer } from "../helpers/webkit.js";

for (const scenario of [
  { width: 360, height: 780, webkit: false, inset: 0 },
  { width: 390, height: 844, webkit: false, inset: 34 },
  { width: 1280, height: 900, webkit: false, inset: 0 },
  { width: 390, height: 844, webkit: true, inset: 34 },
  { width: 820, height: 1180, webkit: true, inset: 20 }
]) {
  test(`PWA viewport ${scenario.webkit ? "WebKit" : "Chromium"} ${scenario.width}: full height and keyboard recovery`, async ({ browser, baseURL }) => {
    const owned = scenario.webkit ? await launchWebKitServer() : null;
    let context: BrowserContext | undefined;
    try {
      context = await (owned?.browser ?? browser).newContext({
        viewport: { width: scenario.width, height: scenario.height },
        hasTouch: scenario.width < 500,
        baseURL, serviceWorkers: "block"
      });
      // Desktop engines cannot reproduce iOS's system chrome. Replay its
      // reported geometry at the real app entry point instead.
      await context.addInitScript(() => {
        Object.defineProperty(navigator, "standalone", { configurable: true, value: true });
        if (!window.visualViewport) throw new Error("visualViewport unavailable");
        Object.defineProperty(window.visualViewport, "height", {
          configurable: true, get: () => window.innerHeight - 47
        });
        Object.defineProperty(window.visualViewport, "offsetTop", { configurable: true, value: 0 });
      });
      const page = await context.newPage();
      await page.goto("/");
      await expect(page.locator('meta[name="apple-mobile-web-app-status-bar-style"]')).toHaveAttribute("content", "default");
      await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
      await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
      const loginResponse = page.waitForResponse(response =>
        response.url().endsWith("/api/auth/login") && response.request().method() === "POST");
      await page.getByRole("button", { name: "登录", exact: true }).click();
      const auth = await loginResponse;
      expect(auth.ok()).toBe(true);
      const { account } = await auth.json() as { account: { id: number } };
      await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
      await page.evaluate(id => localStorage.setItem(`team-chat-reading-layout:${id}`, JSON.stringify({
        version: 1, bible: false, book: true, study: false, chat: true, arrangement: "grid", column: .5, row: .5
      })), account.id);
      await page.reload();
      await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
      await page.addStyleTag({ content: `:root { --safe-bottom: ${scenario.inset}px; }` });
      const appHeight = () => page.locator(".app-shell").evaluate(element => element.getBoundingClientRect().height);
      await expect.poll(appHeight).toBe(scenario.height);
      const input = page.locator(".composer textarea");
      const inputGap = () => input.evaluate(element => window.innerHeight - element.getBoundingClientRect().bottom);
      const restingGap = scenario.inset ? 12 : 8;
      await expect.poll(inputGap).toBeCloseTo(restingGap, 0);
      await input.focus();
      await expect.poll(appHeight).toBe(scenario.height);
      await page.evaluate(() => {
        // iOS 18 pans the root document while revealing the editor. Replay
        // both reports so resizing alone cannot mask the extra scroll.
        let pan = 180;
        Object.defineProperty(window, "scrollY", { configurable: true, get: () => pan });
        Object.defineProperty(window.visualViewport!, "offsetTop", { configurable: true, get: () => pan });
        window.scrollTo = () => {
          pan = 0;
          window.visualViewport!.dispatchEvent(new Event("scroll"));
        };
        Object.defineProperty(window.visualViewport!, "height", { configurable: true, value: window.innerHeight - 300 });
        window.visualViewport!.dispatchEvent(new Event("resize"));
      });
      await expect.poll(appHeight).toBe(scenario.height - 300);
      expect(await page.evaluate(() => window.scrollY)).toBe(0);
      await expect(page.locator("html")).toHaveAttribute("data-keyboard-open", "");
      await expect(page.locator(".composer")).toHaveCSS("padding-bottom", "8px");
      const inputBox = (await input.boundingBox())!;
      expect(inputBox.y).toBeGreaterThanOrEqual(0);
      expect(inputBox.y + inputBox.height).toBeLessThanOrEqual(scenario.height - 300);
      if (scenario.width < 500) {
        const message = `键盘打开时发送 ${scenario.webkit ? "WebKit" : "Chromium"} ${scenario.width} ${Date.now()}`;
        await input.fill(message);
        await page.getByRole("button", { name: "发送", exact: true }).tap();
        await expect(page.locator("[data-message-id]").filter({ hasText: message })).toHaveCount(1);
        await expect(input).toHaveValue("");
        await expect(input).toBeFocused();
        await expect(page.locator("html")).toHaveAttribute("data-keyboard-open", "");
        await expect(page.locator(".composer-send-status, .composer-unconfirmed-row")).toHaveCount(0);
      }
      // Closing the keyboard must restore the app even if the editor stays focused.
      await page.evaluate(() => {
        Object.defineProperty(window.visualViewport!, "height", { configurable: true, value: window.innerHeight - 47 });
        window.visualViewport!.dispatchEvent(new Event("resize"));
      });
      await expect.poll(appHeight).toBe(scenario.height);
      await expect(page.locator("html")).not.toHaveAttribute("data-keyboard-open", "");
      const composer = (await page.locator(".composer").boundingBox())!;
      expect(composer.y + composer.height).toBeCloseTo(scenario.height, 0);
      await expect.poll(inputGap).toBeCloseTo(restingGap, 0);
      await page.screenshot({ path: test.info().outputPath("pwa-viewport.png") });
      if (scenario.inset) {
        const more = page.getByRole("button", { name: "更多功能", exact: true });
        await more.click();
        await expect(page.locator(".more-drawer")).toBeVisible();
        await expect(page.locator(".composer")).toHaveCSS("padding-bottom", `${scenario.inset}px`);
        await more.click();
        await expect.poll(inputGap).toBeCloseTo(restingGap, 0);
        // A browser tab still reserves the complete system inset.
        await page.evaluate(() => {
          Object.defineProperty(navigator, "standalone", { value: false });
          Object.defineProperty(window.visualViewport!, "height", { value: window.innerHeight });
          window.dispatchEvent(new Event("resize"));
        });
        await expect.poll(inputGap).toBeCloseTo(scenario.inset, 0);
      }
    } finally {
      try {
        await context?.close();
      } finally {
        await owned?.close();
      }
    }
  });
}
