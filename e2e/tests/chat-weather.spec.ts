import { expect, test } from "@playwright/test";
import { focusChat } from "../helpers/chat.js";
import { E2E_ADMIN } from "../seed-data.js";

test("水滴与大雨在可见会话绘制，离开页面后停止", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    const paints = { drip: 0, rain: 0, dripArea: 0 };
    Object.defineProperty(window, "__weatherPaints", { value: paints });
    const clear = CanvasRenderingContext2D.prototype.clearRect;
    CanvasRenderingContext2D.prototype.clearRect = function (x, y, w, h) {
      if (this.canvas.classList.contains("drip-layer")) {
        paints.drip++;
        paints.dripArea += w * h;
      }
      if (this.canvas.classList.contains("rain-canvas")) paints.rain++;
      clear.call(this, x, y, w, h);
    };
  });
  const paints = () => page.evaluate(() =>
    (window as Window & { __weatherPaints: { drip: number; rain: number; dripArea: number } }).__weatherPaints);
  await page.goto("/");
  await page.getByPlaceholder("用户名").fill(E2E_ADMIN.username);
  await page.getByPlaceholder("密码").fill(E2E_ADMIN.password);
  await page.getByRole("button", { name: "登录", exact: true }).click();
  await expect(page.getByTestId("active-channel-name")).toBeVisible();
  await focusChat(page);
  for (const text of ["/水滴 檐下的水珠", "在这里看雨", "/下雨 窗外的雨"]) {
    await page.locator(".composer textarea").fill(text);
    await page.getByRole("button", { name: "发送", exact: true }).click();
    await expect(page.locator(".messages-scroll")).toContainText(text.split(" ").at(-1)!);
  }
  await expect.poll(async () => (await paints()).rain).toBeGreaterThan(50);
  await expect.poll(async () => (await paints()).drip).toBeGreaterThan(25);
  await page.screenshot({ path: info.outputPath("chat-weather.png") });
  const sample = await paints();
  const surface = await page.locator(".drip-layer").boundingBox();
  expect(surface).toBeTruthy();
  // Three nearby messages leave most of the canvas untouched.
  expect(sample.dripArea / sample.drip).toBeLessThan(surface!.width * surface!.height / 2);
  await info.attach("canvas-paints", { body: JSON.stringify(sample), contentType: "application/json" });
  await page.evaluate(() => window.dispatchEvent(new Event("pagehide")));
  await expect(page.locator(".rain-canvas")).toHaveCount(0);
  const stopped = await paints();
  await page.evaluate(() => new Promise<void>(resolve => {
    let frames = 0;
    function next() { if (++frames >= 12) resolve(); else requestAnimationFrame(next); }
    requestAnimationFrame(next);
  }));
  expect(await paints()).toEqual(stopped);
});
