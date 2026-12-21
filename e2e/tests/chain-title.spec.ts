import { expect } from "@playwright/test";
import { prepareChatLogin } from "../helpers/chat.js";
import { serverIntegrationTest } from "../helpers/server-integration.js";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";

const test = serverIntegrationTest("chain-title");
test.use({ serviceWorkers: "block" });

test("只填正文时生成标题，失败后保留草稿，并在刷新后显示 Markdown", async ({ page }) => {
  test.setTimeout(60_000);
  const database = new URL(process.env.DATABASE_URL || "invalid:");
  if (process.env.E2E_TEST_RUN !== "1" || process.env.NODE_ENV !== "test" || database.protocol !== "mysql:"
    || !["127.0.0.1", "localhost", "[::1]"].includes(database.hostname) || database.pathname !== "/tm3_e2e") {
    throw new Error("Chain title fixtures require the isolated local tm3_e2e runner.");
  }
  const headers = { authorization: `Bearer ${await prepareChatLogin(page, E2E_ADMIN)}` };
  const settingsUrl = "/api/admin/ai-settings";
  const { buildApp } = await import("../../src/server/index.js");
  const app = await buildApp({ runStartupTasks: false });
  const originalFetch = globalThis.fetch;
  const calls: Array<{ messages: Array<{ role: string; content: string }> }> = [];
  globalThis.fetch = async (input, init) => {
    if (String(input) !== "https://api.deepseek.com/chat/completions") return originalFetch(input, init);
    calls.push(JSON.parse(String(init?.body)));
    return calls.length === 1
      ? Response.json({}, { status: 503 })
      : Response.json({ choices: [{ message: { content: "周六公园清洁报名" } }] });
  };

  try {
    await page.setViewportSize({ width: 360, height: 800 });
    const configured = await app.inject({ method: "POST", url: settingsUrl, headers, payload: { apiKey: "offline-chain-title-key" } });
    expect(configured.statusCode).toBe(200);
    await page.route("**/api/messages", async route => {
      if (route.request().method() !== "POST") return route.continue();
      const result = await app.inject({ method: "POST", url: "/api/messages", headers, payload: route.request().postDataJSON() });
      await route.fulfill({ status: result.statusCode, contentType: "application/json", body: result.body });
    });
    await page.goto("/");
    await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
    await page.getByRole("button", { name: "更多功能" }).click();
    await page.getByRole("button", { name: "接龙", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "发起接龙" });
    const publish = dialog.getByRole("button", { name: "发布接龙", exact: true });
    await expect(publish).toBeDisabled();
    const body = dialog.getByLabel("接龙正文");
    const markdown = "**周六八点**集合\n带上手套\n\n1. 清理步道\n2. 整理草坪";
    await body.fill(markdown);
    await dialog.getByLabel("解析 Markdown").check();
    await publish.click();
    await expect(dialog.getByRole("alert")).toContainText("DeepSeek 暂时无法生成标题");
    await expect(body).toHaveValue(markdown);
    await expect(dialog.getByLabel("解析 Markdown")).toBeChecked();
    await expect(dialog.getByLabel("接龙标题")).toHaveValue("");

    for (const width of [360, 390, 1280]) {
      await page.setViewportSize({ width, height: 800 });
      const field = (await body.boundingBox())!;
      expect(field.x).toBeGreaterThanOrEqual(0);
      expect(field.x + field.width).toBeLessThanOrEqual(width);
    }
    await publish.click();
    await expect(dialog).toBeHidden();
    expect(calls.map(call => call.messages.find(message => message.role === "user")?.content)).toEqual([markdown, markdown]);
    await page.reload();
    const card = page.locator(".chain-card").filter({ has: page.getByRole("heading", { name: "周六公园清洁报名" }) });
    await expect(card.locator(".chain-body strong")).toHaveText("周六八点");
    await expect(card.locator(".chain-body br")).toHaveCount(1);
    await expect(card.locator(".chain-body ol > li")).toHaveText(["清理步道", "整理草坪"]);
    await expect(card.locator(".chain-body ol > li").first()).toHaveCSS("display", "list-item");
  } finally {
    globalThis.fetch = originalFetch;
    await app.inject({ method: "POST", url: settingsUrl, headers, payload: { clearApiKey: true } });
    await app.close();
  }
});
