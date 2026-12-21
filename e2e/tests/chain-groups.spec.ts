import { expect, test } from "@playwright/test";
import { prepareChatLogin } from "../helpers/chat.js";
import { E2E_ADMIN, E2E_CHANNELS } from "../seed-data.js";

test("合并接龙为标签，保留微信表情及每条接龙的报名和结束状态", async ({ page, request }) => {
  test.setTimeout(75_000);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/*", route => new URL(route.request().url()).hostname === "127.0.0.1" ? route.continue() : route.abort());
  const headers = { Authorization: `Bearer ${await prepareChatLogin(page, E2E_ADMIN)}` };
  const response = await request.get("/api/channels", { headers });
  await expect(response).toBeOK();
  const { channels } = await response.json() as { channels: Array<{ name: string; id: number }> };
  const channelId = channels.find(channel => channel.name === E2E_CHANNELS.default)!.id;
  const secondaryId = channels.find(channel => channel.name === E2E_CHANNELS.secondary)!.id;
  async function createChain(topic: string, id = channelId, body?: string) {
    const result = await request.post("/api/messages", {
      headers, data: { channelId: id, type: "chain", chainTopic: topic, chainBody: body, chainBodyFormat: body && "markdown" }
    });
    await expect(result).toBeOK();
    return (await result.json()).message.id as number;
  }
  const first = await createChain("平安夜唱诗 [呲牙]\n一起读约翰福音 3:16");
  const second = await createChain("周四生日蛋糕", channelId, "**下午三点**到场 [呲牙]\n记得带餐具");
  const foreign = await createChain("第二频道的接龙", secondaryId);
  const invalid = await request.post("/api/chains/groups", {
    headers, data: { channelId, messageIds: [first, foreign] }
  });
  expect(invalid.status()).toBe(400);

  await page.goto("/");
  await expect(page.getByTestId("active-channel-name")).toHaveText(E2E_CHANNELS.default);
  const firstRow = page.locator(`[data-message-id="${first}"]`);
  const secondRow = page.locator(`[data-message-id="${second}"]`);
  await expect(firstRow.locator(".chain-card h3 img.wechat-emoji")).toHaveAttribute("alt", "[呲牙]");
  await expect(firstRow.getByRole("button", { name: /约翰福音 3:16/ })).toBeVisible();
  await page.getByRole("button", { name: "更多管理功能", exact: true }).click();
  await page.getByRole("menuitem", { name: "消息多选", exact: true }).click();
  await firstRow.getByRole("button", { name: "选择消息", exact: true }).click();
  await secondRow.getByRole("button", { name: "选择消息", exact: true }).click();
  const published = page.waitForResponse(result => result.url().endsWith("/api/chains/groups") && result.request().method() === "POST");
  await page.getByRole("button", { name: "合并接龙", exact: true }).click();
  const publication = await published;
  expect(publication.ok()).toBe(true);
  const { message: group } = await publication.json();
  const card = page.locator(`[data-message-id="${group.id}"] .chain-group`);
  const tabs = card.getByRole("tablist", { name: "接龙合集" });
  const firstTab = tabs.getByRole("tab", { name: /平安夜唱诗/ });
  const secondTab = tabs.getByRole("tab", { name: "周四生日蛋糕" });
  await expect(firstTab).toHaveAttribute("aria-selected", "true");
  await expect(card.locator("h3 img.wechat-emoji")).toHaveCount(1);
  await expect(firstRow).toBeVisible();
  await expect(secondRow).toBeVisible();

  await firstTab.focus();
  await firstTab.press("ArrowRight");
  await expect(secondTab).toBeFocused();
  await expect(secondTab).toHaveAttribute("aria-selected", "true");
  const panel = card.getByRole("tabpanel");
  await expect(panel.getByRole("heading")).toHaveText("周四生日蛋糕");
  await expect(panel.locator(".chain-body strong")).toHaveText("下午三点");
  await expect(panel.locator(".chain-body br")).toHaveCount(1);
  await expect(panel.locator(".chain-body img.wechat-emoji")).toHaveAttribute("alt", "[呲牙]");
  await panel.getByRole("button", { name: "参与接龙" }).click();
  await page.locator(".chain-join-popover").getByRole("button", { name: "是", exact: true }).click();
  await expect(panel.locator("li")).toContainText(E2E_ADMIN.displayName);
  await expect(panel.locator(".chain-body strong")).toHaveText("下午三点");
  await firstTab.click();
  await expect(panel.locator("li")).toHaveCount(0);

  await secondTab.click();
  await panel.getByRole("button", { name: "终止接龙" }).click();
  await page.getByRole("dialog", { name: "确认终止接龙" }).getByRole("button", { name: "确认终止" }).click();
  await expect(panel.getByRole("img", { name: "已结束" })).toBeVisible();

  await page.reload();
  await expect(firstTab).toHaveAttribute("aria-selected", "true");
  await expect(panel.getByRole("button", { name: "参与接龙" })).toBeVisible();
  await secondTab.click();
  await expect(panel.getByRole("img", { name: "已结束" })).toBeVisible();
  await expect(panel.locator("li")).toContainText(E2E_ADMIN.displayName);
  for (const width of [360, 390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await expect(card).toBeVisible();
    const rect = (await card.boundingBox())!;
    expect(rect.x).toBeGreaterThanOrEqual(0);
    expect(rect.x + rect.width).toBeLessThanOrEqual(width);
    if (width === 390) await card.screenshot({ path: "output/e2e/chain-group-390.png" });
  }
});
